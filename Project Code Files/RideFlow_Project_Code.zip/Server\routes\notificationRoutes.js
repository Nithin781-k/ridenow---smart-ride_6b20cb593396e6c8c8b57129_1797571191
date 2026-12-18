const express = require('express');
const notificationController = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { notificationsQuerySchema } = require('../utils/validators');

const router = express.Router();

router.use(protect);

router.get(
  '/',
  validate(notificationsQuerySchema, 'query'),
  notificationController.listNotifications
);

router.get('/unread-count', notificationController.getUnreadCount);
router.patch('/read-all', csrfProtect, notificationController.markAllAsRead);
router.patch('/:id/read', csrfProtect, notificationController.markAsRead);

module.exports = router;
