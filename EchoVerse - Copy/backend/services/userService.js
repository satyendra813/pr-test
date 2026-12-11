const axios = require('axios');
const User = require('../models/User');

class UserService {
    static async getUserById(userId) {
        try {
            // First try to get from local database
            let user = await User.findById(userId);

            if (!user) {
                // If not found locally, fetch from auth service
                const response = await axios.get(`${process.env.BACKEND_URL}/api/auth/users/${userId}`);
                if (response.data) {
                    // Create or update local user record
                    user = await User.findOneAndUpdate(
                        { _id: userId },
                        response.data,
                        { upsert: true, new: true }
                    );
                }
            }

            return user;
        } catch (error) {
            console.error('Error fetching user:', error);
            throw error;
        }
    }

    static async syncUser(userData) {
        try {
            // Update or create user in local database
            const user = await User.findOneAndUpdate(
                { _id: userData._id },
                userData,
                { upsert: true, new: true }
            );
            return user;
        } catch (error) {
            console.error('Error syncing user:', error);
            throw error;
        }
    }
}

module.exports = UserService; 