const mongoose = require('mongoose');
const Ride = require('../models/Ride');
const DriverProfile = require('../models/DriverProfile');
const Review = require('../models/Review');
const AppError = require('../utils/AppError');
const { RIDE_STATUS, VERIFICATION_STATUS } = require('../config/constants');

function maskReviewerName(fullName) {
  if (!fullName || typeof fullName !== 'string') return 'Rider';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
}

function formatSafeReview(review, { maskReviewer = false } = {}) {
  const reviewerObj =
    review.reviewerId && typeof review.reviewerId === 'object' && review.reviewerId.name
      ? {
          name: maskReviewer
            ? maskReviewerName(review.reviewerId.name)
            : review.reviewerId.name,
        }
      : null;

  const driverObj =
    review.driverUserId && typeof review.driverUserId === 'object' && review.driverUserId.name
      ? {
          id: review.driverUserId._id,
          name: review.driverUserId.name,
        }
      : null;

  const rideObj =
    review.rideId && typeof review.rideId === 'object' && review.rideId.vehicleType
      ? {
          id: review.rideId._id,
          vehicleType: review.rideId.vehicleType,
          pickupAddress: review.rideId.pickupLocation?.address || null,
          dropoffAddress: review.rideId.dropoffLocation?.address || null,
          completedAt: review.rideId.completedAt || null,
        }
      : null;

  return {
    id: review._id,
    rideId: rideObj ? rideObj.id : review.rideId,
    ride: rideObj,
    driverUserId: driverObj ? driverObj.id : review.driverUserId,
    driver: driverObj,
    reviewer: reviewerObj,
    rating: review.rating,
    comment: review.comment || '',
    createdAt: review.createdAt,
  };
}

/**
 * Submits a one-time rating and optional review for an owned completed ride and atomically updates driver aggregates.
 */
async function createRideReview(reviewerId, { rideId, rating, comment = '' }) {
  if (!mongoose.isValidObjectId(rideId)) {
    throw new AppError('Invalid ride ID', 400);
  }

  const session = await mongoose.startSession();
  let createdReview;
  let updatedRating = { ratingAverage: 0, ratingCount: 0 };

  try {
    await session.withTransaction(async () => {
      const ride = await Ride.findById(rideId).session(session);
      if (!ride) {
        throw new AppError('Ride not found', 404);
      }

      if (String(ride.riderId) !== String(reviewerId)) {
        throw new AppError('You can only review rides you booked', 403);
      }

      if (ride.status !== RIDE_STATUS.COMPLETED) {
        throw new AppError('Only completed rides can be reviewed', 409);
      }

      if (!ride.driverId) {
        throw new AppError('This ride has no assigned driver to review', 400);
      }

      if (String(ride.driverId) === String(reviewerId)) {
        throw new AppError('You cannot review your own driver account', 403);
      }

      const driverProfile = await DriverProfile.findOne({ userId: ride.driverId }).session(session);
      if (!driverProfile) {
        throw new AppError('Driver profile not found for this ride', 404);
      }

      const existing = await Review.findOne({ rideId: ride._id }).session(session);
      if (existing) {
        throw new AppError('This ride has already been reviewed', 409);
      }

      const [reviewDoc] = await Review.create(
        [
          {
            rideId: ride._id,
            reviewerId,
            driverUserId: ride.driverId,
            driverProfileId: driverProfile._id,
            rating,
            comment,
          },
        ],
        { session }
      );

      const agg = await Review.aggregate([
        { $match: { driverProfileId: driverProfile._id } },
        {
          $group: {
            _id: '$driverProfileId',
            avgRating: { $avg: '$rating' },
            count: { $sum: 1 },
          },
        },
      ]).session(session);

      const ratingCount = agg[0]?.count ?? 1;
      const ratingAverage = Number((agg[0]?.avgRating ?? rating).toFixed(2));

      await DriverProfile.findOneAndUpdate(
        { _id: driverProfile._id },
        { $set: { ratingAverage, ratingCount } },
        { session, returnDocument: 'after' }
      );

      createdReview = reviewDoc;
      updatedRating = { ratingAverage, ratingCount };
    });
  } catch (error) {
    if (error && (error.code === 11000 || error.codeName === 'WriteConflict')) {
      throw new AppError('This ride has already been reviewed', 409);
    }
    throw error;
  } finally {
    await session.endSession();
  }

  return {
    review: formatSafeReview(createdReview),
    driverRating: updatedRating,
  };
}

/**
 * Lists paginated reviews authored by the authenticated rider.
 */
async function getMyWrittenReviews(reviewerId, { page = 1, limit = 10 }) {
  const skip = (page - 1) * limit;
  const [reviews, total] = await Promise.all([
    Review.find({ reviewerId })
      .populate('rideId', 'vehicleType pickupLocation dropoffLocation completedAt')
      .populate('driverUserId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Review.countDocuments({ reviewerId }),
  ]);

  return {
    reviews: reviews.map((r) => formatSafeReview(r)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Lists paginated feedback received by the authenticated verified driver alongside aggregates.
 */
async function getMyDriverReviews(driverUserId, { page = 1, limit = 10 }) {
  const skip = (page - 1) * limit;
  const [profile, reviews, total] = await Promise.all([
    DriverProfile.findOne({ userId: driverUserId }).select(
      'ratingAverage ratingCount totalCompletedRides verificationStatus'
    ),
    Review.find({ driverUserId })
      .populate('reviewerId', 'name')
      .populate('rideId', 'vehicleType pickupLocation dropoffLocation completedAt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Review.countDocuments({ driverUserId }),
  ]);

  if (!profile || profile.verificationStatus !== VERIFICATION_STATUS.VERIFIED) {
    throw new AppError('Verified driver profile not found', 404);
  }

  return {
    summary: {
      ratingAverage: profile.ratingAverage || 0,
      ratingCount: profile.ratingCount || 0,
      totalCompletedRides: profile.totalCompletedRides || 0,
    },
    reviews: reviews.map((r) => formatSafeReview(r, { maskReviewer: true })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Returns safe public/authenticated rating summary and masked reviews for a driver user.
 */
async function getDriverRatingSummary(driverUserId, { page = 1, limit = 10 }) {
  if (!mongoose.isValidObjectId(driverUserId)) {
    throw new AppError('Invalid driver ID', 400);
  }

  const skip = (page - 1) * limit;
  const [profile, reviews, total] = await Promise.all([
    DriverProfile.findOne({ userId: driverUserId }).select(
      'ratingAverage ratingCount totalCompletedRides verificationStatus'
    ),
    Review.find({ driverUserId })
      .populate('reviewerId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Review.countDocuments({ driverUserId }),
  ]);

  if (!profile || profile.verificationStatus !== VERIFICATION_STATUS.VERIFIED) {
    throw new AppError('Verified driver profile not found', 404);
  }

  return {
    summary: {
      driverUserId,
      ratingAverage: profile.ratingAverage || 0,
      ratingCount: profile.ratingCount || 0,
      totalCompletedRides: profile.totalCompletedRides || 0,
    },
    reviews: reviews.map((r) => formatSafeReview(r, { maskReviewer: true })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

module.exports = {
  createRideReview,
  getMyWrittenReviews,
  getMyDriverReviews,
  getDriverRatingSummary,
};
