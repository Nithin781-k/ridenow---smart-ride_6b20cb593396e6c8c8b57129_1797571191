const express = require('express');
const schedulePublicController = require('../controllers/schedulePublicController');
const { validate } = require('../middleware/validateMiddleware');
const { busScheduleSearchQuerySchema } = require('../utils/validators');

const router = express.Router();

router.get(
  '/search',
  validate(busScheduleSearchQuerySchema, 'query'),
  schedulePublicController.search
);

router.get('/:id', schedulePublicController.getDetails);

module.exports = router;
