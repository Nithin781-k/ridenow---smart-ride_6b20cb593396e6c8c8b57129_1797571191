const mongoose = require('mongoose');

const routeStopSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Stop name is required'],
      trim: true,
      maxlength: [100, 'Stop name cannot exceed 100 characters'],
    },
    address: {
      type: String,
      trim: true,
      maxlength: [200, 'Stop address cannot exceed 200 characters'],
      default: '',
    },
    offsetMinutes: {
      type: Number,
      default: 0,
      min: [0, 'Offset minutes cannot be negative'],
    },
  },
  { _id: false }
);

const routeSchema = new mongoose.Schema(
  {
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BusOperator',
      required: [true, 'Bus operator reference is required'],
    },
    originCity: {
      type: String,
      required: [true, 'Origin city is required'],
      trim: true,
      minlength: [2, 'Origin city must be at least 2 characters'],
      maxlength: [80, 'Origin city cannot exceed 80 characters'],
    },
    destinationCity: {
      type: String,
      required: [true, 'Destination city is required'],
      trim: true,
      minlength: [2, 'Destination city must be at least 2 characters'],
      maxlength: [80, 'Destination city cannot exceed 80 characters'],
    },
    distanceKm: {
      type: Number,
      required: [true, 'Route distance is required'],
      min: [1, 'Distance must be at least 1 km'],
    },
    estimatedDurationMinutes: {
      type: Number,
      required: [true, 'Estimated duration is required'],
      min: [5, 'Estimated duration must be at least 5 minutes'],
    },
    boardingPoints: {
      type: [routeStopSchema],
      default: [],
    },
    droppingPoints: {
      type: [routeStopSchema],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

routeSchema.index({ originCity: 1, destinationCity: 1, isActive: 1 });
routeSchema.index(
  { isActive: 1, originCity: 1, destinationCity: 1 },
  {
    name: 'route_city_ci_lookup',
    collation: { locale: 'en', strength: 2 },
  }
);
routeSchema.index({ operatorId: 1 });

routeSchema.pre('validate', function () {
  if (
    this.originCity &&
    this.destinationCity &&
    this.originCity.trim().toLowerCase() === this.destinationCity.trim().toLowerCase()
  ) {
    this.invalidate('destinationCity', 'Destination city must differ from origin city');
  }
});

module.exports = mongoose.model('Route', routeSchema);
