import { useState } from 'react';
import { submitRideReview } from '../../services/reviewService';

export function RideReviewCard({ ride, onSubmitted }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!ride || ride.status !== 'completed') {
    return null;
  }

  if (ride.review) {
    return (
      <div className="review-summary-box">
        <span className="rating-badge">
          Reviewed: ★ {ride.review.rating}/5
        </span>
        {ride.review.comment && (
          <p className="muted-text">&ldquo;{ride.review.comment}&rdquo;</p>
        )}
      </div>
    );
  }

  if (!ride.driverId) {
    return null;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const response = await submitRideReview({
        rideId: ride.id,
        rating,
        comment: comment.trim(),
      });
      setOpen(false);
      if (onSubmitted) {
        onSubmitted(ride.id, response?.data);
      }
    } catch (err) {
      setError(err.message || 'Could not submit your review.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) {
    return (
      <div className="action-row">
        <button
          type="button"
          className="secondary-button small"
          onClick={() => setOpen(true)}
        >
          Rate Driver
        </button>
      </div>
    );
  }

  return (
    <form className="review-form-box" onSubmit={handleSubmit}>
      <div className="ride-item-top">
        <strong>Rate {ride.driver?.name || 'your driver'}</strong>
        <button
          type="button"
          className="secondary-button small"
          onClick={() => setOpen(false)}
          disabled={submitting}
        >
          Cancel
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="star-picker" role="group" aria-label="Select rating from 1 to 5 stars">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            className={`star-btn${rating >= star ? ' active' : ''}`}
            onClick={() => setRating(star)}
            disabled={submitting}
            aria-pressed={rating === star}
          >
            ★ {star}
          </button>
        ))}
      </div>

      <div className="field">
        <label htmlFor={`review-comment-${ride.id}`}>Feedback (optional)</label>
        <textarea
          id={`review-comment-${ride.id}`}
          rows={2}
          maxLength={500}
          placeholder="How was your trip?"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          disabled={submitting}
        />
      </div>

      <div className="action-row">
        <button type="submit" className="primary-button small" disabled={submitting}>
          {submitting ? 'Submitting...' : 'Submit Rating'}
        </button>
      </div>
    </form>
  );
}
