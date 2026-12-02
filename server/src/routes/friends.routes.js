const express = require('express');
const { asyncHandler } = require('../utils/errors');
const { authenticateToken } = require('../middleware/auth');
const { getFriendsForUser } = require('../services/friends.service');

const router = express.Router();

router.use(authenticateToken);

// Get all friends with their balances and shared groups
router.get('/', asyncHandler(async (req, res) => {
  const userEmail = req.user?.email || '';
  if (!userEmail) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }

  const data = await getFriendsForUser(userEmail);

  res.json({
    success: true,
    data,
  });
}));

module.exports = router;