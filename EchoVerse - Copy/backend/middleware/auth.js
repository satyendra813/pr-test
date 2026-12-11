const axios = require('axios');
const mongoose = require('mongoose');

module.exports = async (req, res, next) => {
    try {
        // Get token from header
        const token = req.header('Authorization')?.replace('Bearer ', '');
        if (!token) {
            return res.status(401).json({ message: 'No token, authorization denied' });
        }

        // Verify token with auth service
        try {
            const response = await axios.get(`${process.env.BACKEND_URL}/api/auth/me`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            // Convert the user ID to ObjectId
            const userId = new mongoose.Types.ObjectId(response.data._id);

            // Add user from auth service response
            req.user = { userId };
            next();
        } catch (error) {
            console.error('Auth service error:', error.response?.data || error.message);
            res.status(401).json({ message: 'Token is not valid' });
        }
    } catch (err) {
        console.error('Auth middleware error:', err);
        res.status(401).json({ message: 'Token is not valid' });
    }
}; 