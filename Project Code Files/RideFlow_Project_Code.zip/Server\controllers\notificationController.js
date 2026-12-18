const notificationService = require('../services/notificationService');

/**
 * GET /api/notifications
 */
async function listNotifications(req, res) {
  const result = await notificationService.listMyNotifications(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * GET /api/notifications/unread-count
 */
async function getUnreadCount(req, res) {
  const result = await notificationService.getUnreadNotificationCount(req.user._id);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * PATCH /api/notifications/:id/read
 */
async function markAsRead(req, res) {
  const result = await notificationService.markNotificationAsRead(
    req.user._id,
    req.params.id
  );

  res.status(200).json({
    success: true,
    message: 'Notification marked as read',
    data: result,
  });
}

/**
 * PATCH /api/notifications/read-all
 */
async function markAllAsRead(req, res) {
  const result = await notificationService.markAllNotificationsAsRead(req.user._id);

  res.status(200).json({
    success: true,
    message: 'All notifications marked as read',
    data: result,
  });
}

module.exports = {
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
};
