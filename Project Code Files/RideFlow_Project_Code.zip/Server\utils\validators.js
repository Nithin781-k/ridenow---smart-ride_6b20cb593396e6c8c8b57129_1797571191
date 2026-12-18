const { z } = require('zod');
const {
  ROLES,
  VEHICLE_TYPES,
  PAYMENT_METHODS,
  ELIGIBLE_PAYMENT_METHODS,
  VERIFICATION_STATUS,
  RIDE_STATUS,
  BUS_TYPES,
  SCHEDULE_STATUS,
  BUS_BOOKING_STATUS,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_STATUS,
  SEAT_PREFERENCES,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_RELATED_TYPES,
  SUPPORT_STATUSES,
} = require('../config/constants');

const phoneRegex = /^\+?[0-9]{10,15}$/;

const registerSchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name cannot exceed 80 characters'),
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address'),
  phone: z
    .string({ required_error: 'Phone number is required' })
    .trim()
    .regex(phoneRegex, 'Phone number must be 10 to 15 digits (optional leading +)'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password cannot exceed 128 characters'),
  role: z
    .enum([ROLES.RIDER], {
      errorMap: () => ({
        message: 'Public registration is only allowed for rider accounts',
      }),
    })
    .optional()
    .default(ROLES.RIDER),
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
  loginType: z.enum(['user', 'admin']).optional(),
});

const rideLocationSchema = z.object({
  address: z
    .string({ required_error: 'Location address is required' })
    .trim()
    .min(3, 'Address must be at least 3 characters')
    .max(200, 'Address cannot exceed 200 characters'),
  lat: z
    .number({
      required_error: 'Latitude is required',
      invalid_type_error: 'Latitude must be a number',
    })
    .finite('Latitude must be a finite number')
    .min(-90, 'Latitude must be >= -90')
    .max(90, 'Latitude must be <= 90'),
  lng: z
    .number({
      required_error: 'Longitude is required',
      invalid_type_error: 'Longitude must be a number',
    })
    .finite('Longitude must be a finite number')
    .min(-180, 'Longitude must be >= -180')
    .max(180, 'Longitude must be <= 180'),
});

const rideVehicleTypeSchema = z.enum(
  [VEHICLE_TYPES.BIKE, VEHICLE_TYPES.AUTO, VEHICLE_TYPES.CAB],
  {
    errorMap: () => ({
      message: 'Vehicle type must be bike, auto, or cab',
    }),
  }
);

const rideEstimateSchema = z.object({
  pickupLocation: rideLocationSchema,
  dropoffLocation: rideLocationSchema,
  vehicleType: rideVehicleTypeSchema,
});

const createRideSchema = z.object({
  pickupLocation: rideLocationSchema,
  dropoffLocation: rideLocationSchema,
  vehicleType: rideVehicleTypeSchema,
  preferredPaymentMethod: z
    .enum(ELIGIBLE_PAYMENT_METHODS)
    .optional()
    .default(PAYMENT_METHODS.CASH),
});

const myRidesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const driverApplicationSchema = z.object({
  licenseNumber: z
    .string({ required_error: 'License number is required' })
    .trim()
    .toUpperCase()
    .min(5, 'License number must be at least 5 characters')
    .max(40, 'License number cannot exceed 40 characters')
    .regex(/^[A-Z0-9-]+$/, 'License number may only contain letters, numbers, and hyphens'),
  licenseExpiry: z.coerce
    .date({
      required_error: 'License expiry date is required',
      invalid_type_error: 'Please provide a valid license expiry date',
    })
    .refine((date) => date > new Date(), {
      message: 'License expiry date must be in the future',
    }),
  vehicle: z.object({
    vehicleType: rideVehicleTypeSchema,
    make: z
      .string({ required_error: 'Vehicle make is required' })
      .trim()
      .min(2, 'Vehicle make must be at least 2 characters')
      .max(50, 'Vehicle make cannot exceed 50 characters'),
    model: z
      .string({ required_error: 'Vehicle model is required' })
      .trim()
      .min(1, 'Vehicle model is required')
      .max(50, 'Vehicle model cannot exceed 50 characters'),
    color: z
      .string({ required_error: 'Vehicle color is required' })
      .trim()
      .min(2, 'Vehicle color must be at least 2 characters')
      .max(30, 'Vehicle color cannot exceed 30 characters'),
    plateNumber: z
      .string({ required_error: 'Plate number is required' })
      .trim()
      .toUpperCase()
      .min(4, 'Plate number must be at least 4 characters')
      .max(20, 'Plate number cannot exceed 20 characters')
      .regex(/^[A-Z0-9-]+$/, 'Plate number may only contain letters, numbers, and hyphens'),
    seatCapacity: z.coerce
      .number({ required_error: 'Seat capacity is required' })
      .int('Seat capacity must be a whole number')
      .min(1, 'Seat capacity must be at least 1')
      .max(6, 'Seat capacity cannot exceed 6'),
  }),
});

const driverAvailabilitySchema = z.object({
  isAvailable: z.boolean({
    required_error: 'isAvailable boolean is required',
    invalid_type_error: 'isAvailable must be a boolean',
  }),
});

const optionalBoolQuerySchema = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

const optionalSearchQuerySchema = z.string().trim().max(80).optional();

const verificationStatusFilterSchema = z
  .enum([
    VERIFICATION_STATUS.PENDING,
    VERIFICATION_STATUS.VERIFIED,
    VERIFICATION_STATUS.REJECTED,
  ])
  .optional();

const adminVerificationListQuerySchema = z.object({
  status: verificationStatusFilterSchema,
  search: optionalSearchQuerySchema,
  isActive: optionalBoolQuerySchema,
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const verifyApplicationSchema = z
  .object({
    status: z.enum([VERIFICATION_STATUS.VERIFIED, VERIFICATION_STATUS.REJECTED], {
      errorMap: () => ({ message: 'Verification status must be verified or rejected' }),
    }),
    rejectionReason: z
      .string()
      .trim()
      .max(300, 'Rejection reason cannot exceed 300 characters')
      .optional(),
  })
  .refine(
    (data) =>
      data.status !== VERIFICATION_STATUS.REJECTED ||
      (typeof data.rejectionReason === 'string' && data.rejectionReason.length >= 3),
    {
      message: 'Rejection reason (at least 3 characters) is required when rejecting',
      path: ['rejectionReason'],
    }
  );

const adminDriverListQuerySchema = adminVerificationListQuerySchema.extend({
  isAvailable: optionalBoolQuerySchema,
});
const verifyDriverSchema = verifyApplicationSchema;
const adminOperatorListQuerySchema = adminVerificationListQuerySchema;
const verifyOperatorSchema = verifyApplicationSchema;

const adminUsersQuerySchema = z.object({
  search: optionalSearchQuerySchema,
  role: z.enum(Object.values(ROLES)).optional(),
  isActive: optionalBoolQuerySchema,
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const adminFleetQuerySchema = z.object({
  assetType: z.enum(['all', 'vehicles', 'buses']).optional().default('all'),
  isActive: optionalBoolQuerySchema,
  search: optionalSearchQuerySchema,
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const driverRideStatusSchema = z.object({
  status: z.enum(
    [
      RIDE_STATUS.ARRIVED,
      RIDE_STATUS.IN_PROGRESS,
      RIDE_STATUS.COMPLETED,
      RIDE_STATUS.CANCELLED,
    ],
    {
      errorMap: () => ({
        message: 'Status must be arrived, in_progress, completed, or cancelled',
      }),
    }
  ),
  cancellationReason: z
    .string()
    .trim()
    .max(300, 'Cancellation reason cannot exceed 300 characters')
    .optional(),
});

const busOperatorApplicationSchema = z.object({
  companyName: z
    .string({ required_error: 'Company name is required' })
    .trim()
    .min(2, 'Company name must be at least 2 characters')
    .max(120, 'Company name cannot exceed 120 characters'),
  licenseNumber: z
    .string({ required_error: 'Operator license number is required' })
    .trim()
    .toUpperCase()
    .min(5, 'License number must be at least 5 characters')
    .max(50, 'License number cannot exceed 50 characters')
    .regex(/^[A-Z0-9-]+$/, 'License number may only contain letters, numbers, and hyphens'),
  contactPhone: z
    .string({ required_error: 'Contact phone is required' })
    .trim()
    .regex(phoneRegex, 'Contact phone must be 10 to 15 digits (optional leading +)'),
  contactEmail: z
    .string({ required_error: 'Contact email is required' })
    .trim()
    .toLowerCase()
    .email('Please provide a valid contact email'),
});

const seatLayoutItemSchema = z.object({
  seatNumber: z
    .string({ required_error: 'Seat number is required' })
    .trim()
    .toUpperCase()
    .min(1, 'Seat number is required')
    .max(10, 'Seat number cannot exceed 10 characters')
    .regex(/^[A-Z0-9-]+$/, 'Seat number may only contain letters, numbers, and hyphens'),
  row: z.coerce.number().int('Row must be an integer').min(1, 'Row must be >= 1').max(30),
  col: z.coerce.number().int('Column must be an integer').min(1, 'Column must be >= 1').max(10),
  deck: z.enum(['lower', 'upper']).optional().default('lower'),
  seatType: z.enum(['seater', 'sleeper']).optional().default('seater'),
});

const busAmenitiesSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, 'Amenity cannot be empty')
      .max(40, 'Amenity cannot exceed 40 characters')
  )
  .max(15, 'Cannot specify more than 15 amenities')
  .optional()
  .default([]);

const busNumberSchema = z
  .string({ required_error: 'Bus number is required' })
  .trim()
  .toUpperCase()
  .min(4, 'Bus number must be at least 4 characters')
  .max(20, 'Bus number cannot exceed 20 characters')
  .regex(/^[A-Z0-9-]+$/, 'Bus number may only contain letters, numbers, and hyphens');

const busNameSchema = z
  .string({ required_error: 'Bus name is required' })
  .trim()
  .min(2, 'Bus name must be at least 2 characters')
  .max(100, 'Bus name cannot exceed 100 characters');

const busTypeSchema = z.enum(Object.values(BUS_TYPES), {
  errorMap: () => ({
    message: 'Bus type must be standard, ac, sleeper, or semi_sleeper',
  }),
});

const busTotalSeatsSchema = z.coerce
  .number({
    required_error: 'Total seats is required',
    invalid_type_error: 'Total seats must be a number',
  })
  .int('Total seats must be a whole number')
  .min(10, 'Bus must have at least 10 seats')
  .max(60, 'Bus cannot exceed 60 seats');

const createBusSchema = z.object({
  busNumber: busNumberSchema,
  busName: busNameSchema,
  busType: busTypeSchema,
  totalSeats: busTotalSeatsSchema,
  seatLayout: z.array(seatLayoutItemSchema).optional(),
  amenities: busAmenitiesSchema,
});

const updateBusSchema = z
  .object({
    busNumber: busNumberSchema.optional(),
    busName: busNameSchema.optional(),
    busType: busTypeSchema.optional(),
    totalSeats: busTotalSeatsSchema.optional(),
    seatLayout: z.array(seatLayoutItemSchema).optional(),
    amenities: busAmenitiesSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one bus field to update',
  });

const operatorResourceListQuerySchema = z.object({
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const busLayoutPreviewQuerySchema = z.object({
  busType: z.enum(Object.values(BUS_TYPES), {
    errorMap: () => ({ message: 'Bus type must be standard, ac, sleeper, or semi_sleeper' }),
  }),
  totalSeats: z.coerce
    .number({
      required_error: 'Total seats count is required',
      invalid_type_error: 'Total seats must be a number',
    })
    .int('Total seats must be a whole number')
    .min(10, 'Bus must have at least 10 seats')
    .max(60, 'Bus cannot exceed 60 seats'),
});

const toggleActiveStatusSchema = z.object({
  isActive: z.boolean({
    required_error: 'isActive boolean is required',
    invalid_type_error: 'isActive must be a boolean',
  }),
});

const routeStopSchema = z.object({
  name: z
    .string({ required_error: 'Stop name is required' })
    .trim()
    .min(2, 'Stop name must be at least 2 characters')
    .max(100, 'Stop name cannot exceed 100 characters'),
  address: z
    .string()
    .trim()
    .max(200, 'Stop address cannot exceed 200 characters')
    .optional()
    .default(''),
  offsetMinutes: z.coerce
    .number({ invalid_type_error: 'Offset minutes must be a number' })
    .min(0, 'Offset minutes cannot be negative')
    .max(4320, 'Offset minutes is too large')
    .optional()
    .default(0),
});

const cityNameSchema = (label) =>
  z
    .string({ required_error: `${label} is required` })
    .trim()
    .min(2, `${label} must be at least 2 characters`)
    .max(80, `${label} cannot exceed 80 characters`);

const createRouteSchema = z
  .object({
    originCity: cityNameSchema('Origin city'),
    destinationCity: cityNameSchema('Destination city'),
    distanceKm: z.coerce
      .number({
        required_error: 'Route distance is required',
        invalid_type_error: 'Route distance must be a number',
      })
      .finite()
      .min(1, 'Distance must be at least 1 km')
      .max(5000, 'Distance cannot exceed 5000 km'),
    estimatedDurationMinutes: z.coerce
      .number({
        required_error: 'Estimated duration is required',
        invalid_type_error: 'Estimated duration must be a number',
      })
      .int('Estimated duration must be a whole number of minutes')
      .min(5, 'Estimated duration must be at least 5 minutes')
      .max(4320, 'Estimated duration cannot exceed 4320 minutes'),
    boardingPoints: z
      .array(routeStopSchema)
      .max(20, 'Cannot exceed 20 boarding points')
      .optional()
      .default([]),
    droppingPoints: z
      .array(routeStopSchema)
      .max(20, 'Cannot exceed 20 dropping points')
      .optional()
      .default([]),
  })
  .refine(
    (data) =>
      data.originCity.trim().toLowerCase() !== data.destinationCity.trim().toLowerCase(),
    {
      message: 'Destination city must differ from origin city',
      path: ['destinationCity'],
    }
  );

const updateRouteSchema = z
  .object({
    originCity: cityNameSchema('Origin city').optional(),
    destinationCity: cityNameSchema('Destination city').optional(),
    distanceKm: z.coerce
      .number({ invalid_type_error: 'Route distance must be a number' })
      .finite()
      .min(1, 'Distance must be at least 1 km')
      .max(5000, 'Distance cannot exceed 5000 km')
      .optional(),
    estimatedDurationMinutes: z.coerce
      .number({ invalid_type_error: 'Estimated duration must be a number' })
      .int('Estimated duration must be a whole number of minutes')
      .min(5, 'Estimated duration must be at least 5 minutes')
      .max(4320, 'Estimated duration cannot exceed 4320 minutes')
      .optional(),
    boardingPoints: z.array(routeStopSchema).max(20).optional(),
    droppingPoints: z.array(routeStopSchema).max(20).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one route field to update',
  });

const objectIdStringSchema = (label) =>
  z
    .string({ required_error: `${label} is required` })
    .trim()
    .regex(/^[a-fA-F0-9]{24}$/, `Invalid ${label}`);

const createScheduleSchema = z
  .object({
    busId: objectIdStringSchema('bus ID'),
    routeId: objectIdStringSchema('route ID'),
    departureTime: z.coerce.date({
      required_error: 'Departure date and time is required',
      invalid_type_error: 'Invalid departure date and time',
    }),
    arrivalTime: z.coerce.date({
      required_error: 'Arrival date and time is required',
      invalid_type_error: 'Invalid arrival date and time',
    }),
    baseFare: z.coerce
      .number({
        required_error: 'Base fare is required',
        invalid_type_error: 'Base fare must be a number',
      })
      .finite()
      .min(1, 'Base fare must be at least 1 INR')
      .max(50000, 'Base fare cannot exceed 50000 INR'),
  })
  .refine((data) => data.departureTime > new Date(), {
    message: 'Departure time must be in the future',
    path: ['departureTime'],
  })
  .refine((data) => data.arrivalTime > data.departureTime, {
    message: 'Arrival time must be after departure time',
    path: ['arrivalTime'],
  });

const updateScheduleSchema = z
  .object({
    busId: objectIdStringSchema('bus ID').optional(),
    routeId: objectIdStringSchema('route ID').optional(),
    departureTime: z.coerce
      .date({ invalid_type_error: 'Invalid departure date and time' })
      .optional(),
    arrivalTime: z.coerce
      .date({ invalid_type_error: 'Invalid arrival date and time' })
      .optional(),
    baseFare: z.coerce
      .number({ invalid_type_error: 'Base fare must be a number' })
      .finite()
      .min(1, 'Base fare must be at least 1 INR')
      .max(50000, 'Base fare cannot exceed 50000 INR')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one schedule field to update',
  });

const scheduleListQuerySchema = z.object({
  status: z.enum(Object.values(SCHEDULE_STATUS)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const updateScheduleStatusSchema = z.object({
  status: z.enum(
    [
      SCHEDULE_STATUS.BOARDING,
      SCHEDULE_STATUS.DEPARTED,
      SCHEDULE_STATUS.COMPLETED,
      SCHEDULE_STATUS.CANCELLED,
    ],
    {
      errorMap: () => ({
        message: 'Schedule status must be boarding, departed, completed, or cancelled',
      }),
    }
  ),
});

const busScheduleSearchQuerySchema = z
  .object({
    origin: z
      .string({ required_error: 'Origin city is required' })
      .trim()
      .min(2, 'Origin city must be at least 2 characters')
      .max(80, 'Origin city cannot exceed 80 characters'),
    destination: z
      .string({ required_error: 'Destination city is required' })
      .trim()
      .min(2, 'Destination city must be at least 2 characters')
      .max(80, 'Destination city cannot exceed 80 characters'),
    date: z
      .string({ required_error: 'Travel date is required' })
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Travel date must be in YYYY-MM-DD format'),
    tzOffsetMinutes: z.coerce.number().int().min(-840).max(840).optional().default(0),
  })
  .refine((d) => d.origin.toLowerCase() !== d.destination.toLowerCase(), {
    message: 'Destination city must differ from origin city',
    path: ['destination'],
  });

const bookingPassengerSchema = z.object({
  name: z
    .string({ required_error: 'Passenger name is required' })
    .trim()
    .min(2, 'Passenger name must be at least 2 characters')
    .max(80, 'Passenger name cannot exceed 80 characters'),
  age: z.coerce
    .number({
      required_error: 'Passenger age is required',
      invalid_type_error: 'Passenger age must be a number',
    })
    .int('Passenger age must be a whole number')
    .min(1, 'Passenger age must be at least 1')
    .max(120, 'Passenger age cannot exceed 120'),
  gender: z.enum(['male', 'female', 'other'], {
    errorMap: () => ({ message: 'Gender must be male, female, or other' }),
  }),
  seatNumber: z
    .string({ required_error: 'Passenger seat number is required' })
    .trim()
    .toUpperCase()
    .min(1, 'Passenger seat number is required')
    .max(10, 'Seat number cannot exceed 10 characters'),
});

const createBusBookingSchema = z
  .object({
    scheduleId: objectIdStringSchema('schedule ID'),
    seatNumbers: z
      .array(
        z
          .string()
          .trim()
          .toUpperCase()
          .min(1, 'Seat number cannot be empty')
          .max(10, 'Seat number cannot exceed 10 characters')
      )
      .min(1, 'Select at least 1 seat')
      .max(6, 'You can book up to 6 seats per reservation'),
    passengers: z.array(bookingPassengerSchema).min(1).max(6),
    boardingPoint: z
      .string({ required_error: 'Boarding point is required' })
      .trim()
      .min(2, 'Boarding point must be at least 2 characters')
      .max(120, 'Boarding point cannot exceed 120 characters'),
    droppingPoint: z
      .string({ required_error: 'Dropping point is required' })
      .trim()
      .min(2, 'Dropping point must be at least 2 characters')
      .max(120, 'Dropping point cannot exceed 120 characters'),
  })
  .refine((d) => new Set(d.seatNumbers).size === d.seatNumbers.length, {
    message: 'Duplicate seat numbers are not allowed',
    path: ['seatNumbers'],
  })
  .refine((d) => d.passengers.length === d.seatNumbers.length, {
    message: 'Provide one passenger entry for each selected seat',
    path: ['passengers'],
  })
  .refine(
    (d) => {
      const seatSet = new Set(d.seatNumbers);
      return d.passengers.every((p) => seatSet.has(p.seatNumber));
    },
    {
      message: 'Passenger seat numbers must match selected seats',
      path: ['passengers'],
    }
  );

const myBusBookingsQuerySchema = z.object({
  status: z.enum(Object.values(BUS_BOOKING_STATUS)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const optionalDateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
  .optional();

const adminRidesQuerySchema = z.object({
  status: z.enum(Object.values(RIDE_STATUS)).optional(),
  vehicleType: rideVehicleTypeSchema.optional(),
  date: optionalDateStringSchema,
  tzOffsetMinutes: z.coerce.number().int().min(-840).max(840).optional().default(0),
  search: optionalSearchQuerySchema,
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const adminBusBookingsQuerySchema = z.object({
  status: z.enum(Object.values(BUS_BOOKING_STATUS)).optional(),
  date: optionalDateStringSchema,
  tzOffsetMinutes: z.coerce.number().int().min(-840).max(840).optional().default(0),
  search: optionalSearchQuerySchema,
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const adminPaymentsQuerySchema = z.object({
  status: z.enum(Object.values(PAYMENT_STATUS)).optional(),
  method: z.enum(Object.values(PAYMENT_METHODS)).optional(),
  bookingType: z.enum(Object.values(PAYMENT_BOOKING_TYPES)).optional(),
  search: optionalSearchQuerySchema,
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const userPreferencesPatchSchema = z
  .object({
    defaultPaymentMethod: z.enum(ELIGIBLE_PAYMENT_METHODS).optional(),
    inAppNotifications: z.boolean().optional(),
    emailNotifications: z.boolean().optional(),
    preferredSeatType: z.enum(Object.values(SEAT_PREFERENCES)).optional(),
  })
  .strict();

const updateAccountProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(80, 'Name cannot exceed 80 characters')
      .optional(),
    phone: z
      .string()
      .trim()
      .regex(phoneRegex, 'Phone number must be 10 to 15 digits (optional leading +)')
      .optional(),
    preferences: userPreferencesPatchSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      (data.preferences !== undefined && Object.keys(data.preferences).length > 0),
    {
      message: 'Provide at least one profile or preference field to update',
    }
  );

const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ required_error: 'Current password is required' })
      .min(1, 'Current password is required'),
    newPassword: z
      .string({ required_error: 'New password is required' })
      .min(8, 'New password must be at least 8 characters')
      .max(128, 'Password cannot exceed 128 characters'),
  })
  .strict()
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must differ from current password',
    path: ['newPassword'],
  });

const createReviewSchema = z
  .object({
    rideId: z
      .string({ required_error: 'Ride ID is required' })
      .trim()
      .min(1, 'Ride ID is required'),
    rating: z
      .number({
        required_error: 'Rating is required',
        invalid_type_error: 'Rating must be a whole number from 1 to 5',
      })
      .int('Rating must be a whole integer between 1 and 5')
      .min(1, 'Rating must be at least 1')
      .max(5, 'Rating cannot exceed 5'),
    comment: z
      .string()
      .trim()
      .max(500, 'Review comment cannot exceed 500 characters')
      .optional()
      .default(''),
  })
  .strict();

const reviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const notificationsQuerySchema = z.object({
  unreadOnly: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(15),
});

const createSupportTicketSchema = z
  .object({
    category: z.enum(Object.values(SUPPORT_CATEGORIES)),
    priority: z.enum(Object.values(SUPPORT_PRIORITIES)).optional().default(SUPPORT_PRIORITIES.MEDIUM),
    subject: z
      .string({ required_error: 'Subject is required' })
      .trim()
      .min(4, 'Subject must be at least 4 characters')
      .max(120, 'Subject cannot exceed 120 characters'),
    description: z
      .string({ required_error: 'Description is required' })
      .trim()
      .min(10, 'Description must be at least 10 characters')
      .max(1500, 'Description cannot exceed 1500 characters'),
    relatedType: z
      .enum(Object.values(SUPPORT_RELATED_TYPES))
      .optional()
      .default(SUPPORT_RELATED_TYPES.NONE),
    relatedId: z.string().trim().min(1).optional().nullable(),
  })
  .strict()
  .refine(
    (data) => {
      if (data.relatedType !== SUPPORT_RELATED_TYPES.NONE && !data.relatedId) {
        return false;
      }
      return true;
    },
    {
      message: 'A related resource ID is required when linking a ride, bus booking, or payment',
      path: ['relatedId'],
    }
  );

const mySupportTicketsQuerySchema = z.object({
  status: z.enum(Object.values(SUPPORT_STATUSES)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const customerSupportReplySchema = z
  .object({
    body: z
      .string({ required_error: 'Reply message is required' })
      .trim()
      .min(1, 'Reply message cannot be empty')
      .max(1500, 'Reply cannot exceed 1500 characters'),
  })
  .strict();

const adminSupportTicketsQuerySchema = z.object({
  status: z.enum(Object.values(SUPPORT_STATUSES)).optional(),
  category: z.enum(Object.values(SUPPORT_CATEGORIES)).optional(),
  priority: z.enum(Object.values(SUPPORT_PRIORITIES)).optional(),
  search: optionalSearchQuerySchema,
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const adminSupportReplySchema = z
  .object({
    body: z
      .string({ required_error: 'Reply message is required' })
      .trim()
      .min(1, 'Reply message cannot be empty')
      .max(1500, 'Reply cannot exceed 1500 characters'),
    isInternal: z.boolean().optional().default(false),
  })
  .strict();

const adminUpdateSupportStatusSchema = z
  .object({
    status: z.enum(Object.values(SUPPORT_STATUSES)),
    resolutionNote: z.string().trim().max(500).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

const driverLocationUpdateSchema = z
  .object({
    rideId: z
      .string({ required_error: 'Ride ID is required' })
      .trim()
      .min(1, 'Ride ID is required'),
    lat: z
      .number({
        required_error: 'Latitude is required',
        invalid_type_error: 'Latitude must be a number',
      })
      .finite('Latitude must be a finite number')
      .min(-90, 'Latitude must be >= -90')
      .max(90, 'Latitude must be <= 90'),
    lng: z
      .number({
        required_error: 'Longitude is required',
        invalid_type_error: 'Longitude must be a number',
      })
      .finite('Longitude must be a finite number')
      .min(-180, 'Longitude must be >= -180')
      .max(180, 'Longitude must be <= 180'),
    heading: z
      .number()
      .finite()
      .min(0, 'Heading must be >= 0')
      .max(360, 'Heading must be <= 360')
      .nullable()
      .optional(),
    recordedAt: z.union([z.string().trim(), z.number()]).optional(),
  })
  .strict();

const riderCancelRideSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .max(300, 'Cancellation reason cannot exceed 300 characters')
      .optional()
      .default('Cancelled by rider'),
  })
  .strict();

const createRazorpayOrderSchema = z
  .object({
    bookingType: z.enum(Object.values(PAYMENT_BOOKING_TYPES), {
      errorMap: () => ({ message: 'Booking type must be ride or bus_booking' }),
    }),
    bookingId: objectIdStringSchema('booking ID'),
  })
  .strict();

const verifyRazorpayPaymentSchema = z
  .object({
    razorpayOrderId: z
      .string({ required_error: 'Razorpay order ID is required' })
      .trim()
      .min(5, 'Invalid Razorpay order ID')
      .max(100, 'Invalid Razorpay order ID'),
    razorpayPaymentId: z
      .string({ required_error: 'Razorpay payment ID is required' })
      .trim()
      .min(5, 'Invalid Razorpay payment ID')
      .max(100, 'Invalid Razorpay payment ID'),
    razorpaySignature: z
      .string({ required_error: 'Razorpay signature is required' })
      .trim()
      .min(10, 'Invalid Razorpay signature')
      .max(200, 'Invalid Razorpay signature'),
  })
  .strict();

const recordRazorpayFailureSchema = z
  .object({
    razorpayOrderId: z
      .string({ required_error: 'Razorpay order ID is required' })
      .trim()
      .min(5, 'Invalid Razorpay order ID')
      .max(100, 'Invalid Razorpay order ID'),
    razorpayPaymentId: z.string().trim().max(100).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

const myPaymentsQuerySchema = z.object({
  status: z.enum(Object.values(PAYMENT_STATUS)).optional(),
  bookingType: z.enum(Object.values(PAYMENT_BOOKING_TYPES)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});

const qrDemoTokenSchema = z
  .string({ required_error: 'QR demo payment token is required' })
  .trim()
  .min(32, 'Invalid QR demo payment token')
  .max(200, 'Invalid QR demo payment token');

const createQrDemoSessionSchema = z
  .object({
    rideId: objectIdStringSchema('ride ID'),
  })
  .strict();

const getQrDemoSessionQuerySchema = z
  .object({
    token: qrDemoTokenSchema,
  })
  .strict();

const confirmQrDemoPaymentSchema = z
  .object({
    token: qrDemoTokenSchema,
    confirmDemoPayment: z.literal(true, {
      errorMap: () => ({ message: 'Explicit confirmation is required to complete demo payment' }),
    }),
  })
  .strict();

module.exports = {
  registerSchema,
  loginSchema,
  rideEstimateSchema,
  createRideSchema,
  myRidesQuerySchema,
  driverApplicationSchema,
  driverAvailabilitySchema,
  adminDriverListQuerySchema,
  verifyDriverSchema,
  adminOperatorListQuerySchema,
  verifyOperatorSchema,
  driverRideStatusSchema,
  busOperatorApplicationSchema,
  busLayoutPreviewQuerySchema,
  createBusSchema,
  updateBusSchema,
  operatorResourceListQuerySchema,
  toggleActiveStatusSchema,
  createRouteSchema,
  updateRouteSchema,
  createScheduleSchema,
  updateScheduleSchema,
  scheduleListQuerySchema,
  updateScheduleStatusSchema,
  busScheduleSearchQuerySchema,
  createBusBookingSchema,
  myBusBookingsQuerySchema,
  adminUsersQuerySchema,
  adminFleetQuerySchema,
  adminRidesQuerySchema,
  adminBusBookingsQuerySchema,
  adminPaymentsQuerySchema,
  updateAccountProfileSchema,
  changePasswordSchema,
  createReviewSchema,
  reviewsQuerySchema,
  notificationsQuerySchema,
  createSupportTicketSchema,
  mySupportTicketsQuerySchema,
  customerSupportReplySchema,
  adminSupportTicketsQuerySchema,
  adminSupportReplySchema,
  adminUpdateSupportStatusSchema,
  driverLocationUpdateSchema,
  riderCancelRideSchema,
  createRazorpayOrderSchema,
  verifyRazorpayPaymentSchema,
  recordRazorpayFailureSchema,
  myPaymentsQuerySchema,
  createQrDemoSessionSchema,
  getQrDemoSessionQuerySchema,
  confirmQrDemoPaymentSchema,
};
