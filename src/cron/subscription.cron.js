const cron = require('node-cron');
const User = require('../models/user.model');

// Run every day at 12:00 AM (midnight)
cron.schedule('0 0 * * *', async () => {
  try {
    console.log('⏳ [CRON] Starting daily subscription expiration check...');
    
    const now = new Date();
    
    // Find all users who are currently plus/premium and their subscription has expired
    const expiredUsers = await User.find({
      role: { $in: ['plus', 'premium'] },
      subscriptionExpiresAt: { $lt: now }
    });
    
    if (expiredUsers.length === 0) {
      console.log('✅ [CRON] No expired subscriptions found today.');
      return;
    }
    
    // Downgrade all found users
    const userIds = expiredUsers.map(user => user._id);
    
    const result = await User.updateMany(
      { _id: { $in: userIds } },
      { 
        $set: { role: 'user', subscriptionExpiresAt: null }
      }
    );
    
    console.log(`✅ [CRON] Successfully downgraded ${result.modifiedCount} expired subscriptions back to normal user.`);
  } catch (error) {
    console.error('❌ [CRON] Error running subscription expiration check:', error);
  }
});

console.log('🗓️  Subscription cron job initialized. Runs daily at 12:00 AM.');
