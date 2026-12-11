const express = require('express');
const router = express.Router();
const Story = require('../models/Story');

// Get all unique tags
router.get('/', async (req, res) => {
    try {
        const stories = await Story.find({ status: 'published' });
        const tags = [...new Set(stories.flatMap(story => story.tags))];
        res.json({ tags });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Get stories by tag
router.get('/:tag', async (req, res) => {
    try {
        const { page = 1, limit = 10 } = req.query;
        const stories = await Story.find({
            tags: req.params.tag,
            status: 'published'
        })
            .populate('author', 'name')
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));

        const total = await Story.countDocuments({
            tags: req.params.tag,
            status: 'published'
        });

        res.json({
            stories,
            totalPages: Math.ceil(total / limit),
            currentPage: page
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router; 