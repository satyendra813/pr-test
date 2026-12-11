const express = require('express');
const router = express.Router();
const Story = require('../models/Story');
const auth = require('../middleware/auth');
const ttsService = require('../services/ttsService');
const imageService = require('../services/imageService');
const fileUtils = require('../utils/fileUtils');
const Comment = require('../models/Comment');
const fs = require('fs');

// Get all published stories with pagination and filtering
router.get('/', auth, async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const tag = req.query.tag;
        const search = req.query.search;

        const query = { status: 'published' };
        if (tag) query.tags = tag;
        if (search) {
            query.$text = { $search: search };
        }

        const stories = await Story.find(query)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit);

        // Populate author data for each story
        const populatedStories = await Promise.all(
            stories.map(story => story.populateAuthor())
        );

        const total = await Story.countDocuments(query);

        res.json({
            stories: populatedStories,
            currentPage: page,
            totalPages: Math.ceil(total / limit),
            totalStories: total
        });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Get featured stories
router.get('/featured', auth, async (req, res) => {
    try {
        const stories = await Story.find({
            status: 'published',
            isFeatured: true
        })
            .populate('author', 'username name profileImage')
            .sort({ createdAt: -1 })
            .limit(5);

        res.json(stories);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Get single story
router.get('/:id', auth, async (req, res) => {
    try {
        const story = await Story.findById(req.params.id)
            .populate('author', 'name avatar')
            .populate('commentCount');

        if (!story) {
            return res.status(404).json({ error: 'Story not found' });
        }

        // Increment views
        story.views = story.views + 1;
        await story.save();

        // Populate author data
        await story.populateAuthor();
        res.json(story);
    } catch (error) {
        console.error('Error fetching story:', error);
        res.status(500).json({ error: 'Failed to fetch story' });
    }
});

// Create new story
router.post('/', auth, async (req, res) => {
    // Keep track of created files to clean up on failure
    const createdFiles = {
        audio: null,
        banner: null,
        images: []
    };

    try {
        const {
            title,
            content,
            excerpt,
            tags
        } = req.body;

        // Validate content length
        if (!content || content.trim().length === 0) {
            return res.status(400).json({ error: 'Content is required' });
        }

        if (content.length > 5000) {
            return res.status(400).json({ error: 'Content is too long (max 5000 characters)' });
        }

        // Convert comma-separated tags string to array
        const convertedTags = tags
            ? tags.split(',')
                .map(tag => tag.trim())
                .filter(tag => tag.length > 0)
            : [];

        // Generate audio using TTS service
        console.log('Generating audio...');
        const audioBuffer = await ttsService.generateStoryAudio(content);
        const audioFileName = fileUtils.generateFileName('audio', 'mp3');
        const audioPath = await fileUtils.saveFile(
            audioBuffer,
            'uploads/audio',
            audioFileName
        );
        createdFiles.audio = audioPath;
        const audioUrl = `${req.protocol}://${req.get('host')}/uploads/audio/${audioFileName}`;

        // Generate images using Image service
        console.log('Generating images...');
        const images = await imageService.generateStoryImages(content);

        // Save banner image
        const bannerFileName = fileUtils.generateFileName('banner', 'png');
        const bannerPath = await fileUtils.saveFile(
            images.banner,
            'uploads/banners',
            bannerFileName
        );
        createdFiles.banner = bannerPath;
        const bannerUrl = `${req.protocol}://${req.get('host')}/uploads/banners/${bannerFileName}`;

        // Save story images
        const storyImages = [];
        for (let i = 0; i < images.images.length; i++) {
            const imageFileName = fileUtils.generateFileName(`image_${i + 1}`, 'png');
            const imagePath = await fileUtils.saveFile(
                images.images[i],
                'uploads/images',
                imageFileName
            );
            createdFiles.images.push(imagePath);
            const imageUrl = `${req.protocol}://${req.get('host')}/uploads/images/${imageFileName}`;

            storyImages.push({
                url: imageUrl,
                position: i === 0 ? 'top' : i === 1 ? 'middle' : 'bottom'
            });
        }

        // Create new story
        const story = new Story({
            title,
            content,
            excerpt: excerpt || content.substring(0, 200) + '...',
            coverImage: bannerUrl,
            tags: convertedTags || [],
            author: req.user.userId,
            audioUrl,
            images: storyImages,
            status: 'published'
        });

        await story.save();
        res.status(201).json(story);
    } catch (error) {
        // Clean up any created files on failure
        try {
            if (createdFiles.audio && fs.existsSync(createdFiles.audio)) {
                fs.unlinkSync(createdFiles.audio);
            }
            if (createdFiles.banner && fs.existsSync(createdFiles.banner)) {
                fs.unlinkSync(createdFiles.banner);
            }
            createdFiles.images.forEach(imagePath => {
                if (fs.existsSync(imagePath)) {
                    fs.unlinkSync(imagePath);
                }
            });
        } catch (cleanupError) {
            console.error('Error cleaning up files:', cleanupError);
        }

        console.error('Error creating story:', error);
        res.status(500).json({ error: 'Failed to create story' });
    }
});

// Save story as draft
router.post('/draft', auth, async (req, res) => {
    // Keep track of created files to clean up on failure
    const createdFiles = {
        audio: null,
        banner: null,
        images: []
    };

    try {
        const {
            title,
            content,
            excerpt,
            tags
        } = req.body;

        // Validate content length
        if (!content || content.trim().length === 0) {
            return res.status(400).json({ error: 'Content is required' });
        }

        if (content.length > 5000) {
            return res.status(400).json({ error: 'Content is too long (max 5000 characters)' });
        }

        const convertedTags = tags
            ? tags.split(',')
                .map(tag => tag.trim())
                .filter(tag => tag.length > 0)
            : [];

        // Generate audio using TTS service
        console.log('Generating audio...');
        const audioBuffer = await ttsService.generateStoryAudio(content);
        const audioFileName = fileUtils.generateFileName('audio', 'mp3');
        const audioPath = await fileUtils.saveFile(
            audioBuffer,
            'uploads/audio',
            audioFileName
        );
        createdFiles.audio = audioPath;
        const audioUrl = `${req.protocol}://${req.get('host')}/uploads/audio/${audioFileName}`;

        // Generate images using Image service
        console.log('Generating images...');
        const images = await imageService.generateStoryImages(content);

        // Save banner image
        const bannerFileName = fileUtils.generateFileName('banner', 'png');
        const bannerPath = await fileUtils.saveFile(
            images.banner,
            'uploads/banners',
            bannerFileName
        );
        createdFiles.banner = bannerPath;
        const bannerUrl = `${req.protocol}://${req.get('host')}/uploads/banners/${bannerFileName}`;

        // Save story images
        const storyImages = [];
        for (let i = 0; i < images.images.length; i++) {
            const imageFileName = fileUtils.generateFileName(`image_${i + 1}`, 'png');
            const imagePath = await fileUtils.saveFile(
                images.images[i],
                'uploads/images',
                imageFileName
            );
            createdFiles.images.push(imagePath);
            const imageUrl = `${req.protocol}://${req.get('host')}/uploads/images/${imageFileName}`;

            storyImages.push({
                url: imageUrl,
                position: i === 0 ? 'left' : i === 1 ? 'right' : 'center'
            });
        }

        // Create new story
        const story = new Story({
            title,
            content,
            excerpt: excerpt || content.substring(0, 200) + '...',
            coverImage: bannerUrl,
            tags: convertedTags || [],
            author: req.user.userId,
            audioUrl,
            images: storyImages,
            status: 'draft'
        });

        await story.save();
        res.status(201).json(story);
    } catch (error) {
        // Clean up any created files on failure
        try {
            if (createdFiles.audio && fs.existsSync(createdFiles.audio)) {
                fs.unlinkSync(createdFiles.audio);
            }
            if (createdFiles.banner && fs.existsSync(createdFiles.banner)) {
                fs.unlinkSync(createdFiles.banner);
            }
            createdFiles.images.forEach(imagePath => {
                if (fs.existsSync(imagePath)) {
                    fs.unlinkSync(imagePath);
                }
            });
        } catch (cleanupError) {
            console.error('Error cleaning up files:', cleanupError);
        }

        console.error('Error creating draft:', error);
        res.status(500).json({ error: 'Failed to create draft' });
    }
});

// Update story
router.put('/:id', auth, async (req, res) => {
    try {
        const story = await Story.findById(req.params.id);
        if (!story) {
            return res.status(404).json({ error: 'Story not found' });
        }

        // Compare ObjectIds directly
        if (!story.author.equals(req.user.userId)) {
            return res.status(403).json({ error: 'Not authorized' });
        }

        const {
            title,
            content,
            excerpt,
            tags,
            status
        } = req.body;

        // If content is updated and story is being published, generate new media
        if (content && content !== story.content && status === 'published') {
            // Generate new audio
            const audioBuffer = await ttsService.generateStoryAudio(content);
            const audioFileName = fileUtils.generateFileName('audio', 'mp3');
            const audioPath = await fileUtils.saveFile(
                audioBuffer,
                'uploads/audio',
                audioFileName
            );
            story.audioUrl = `${req.protocol}://${req.get('host')}/uploads/audio/${audioFileName}`;

            // Generate new images
            const images = await imageService.generateStoryImages(content);

            // Update banner
            const bannerFileName = fileUtils.generateFileName('banner', 'png');
            const bannerPath = await fileUtils.saveFile(
                images.banner,
                'uploads/banners',
                bannerFileName
            );
            story.coverImage = `${req.protocol}://${req.get('host')}/uploads/banners/${bannerFileName}`;

            // Update story images
            const storyImages = [];
            for (let i = 0; i < images.images.length; i++) {
                const imageFileName = fileUtils.generateFileName(`image_${i + 1}`, 'png');
                const imagePath = await fileUtils.saveFile(
                    images.images[i],
                    'uploads/images',
                    imageFileName
                );
                const imageUrl = `${req.protocol}://${req.get('host')}/uploads/images/${imageFileName}`;

                storyImages.push({
                    url: imageUrl,
                    position: i === 0 ? 'top' : i === 1 ? 'middle' : 'bottom'
                });
            }
            story.images = storyImages;
        }

        // Update other fields
        if (title) story.title = title;
        if (content) story.content = content;
        if (excerpt) story.excerpt = excerpt;
        if (tags) story.tags = tags;
        if (status) story.status = status;

        story.lastEdited = Date.now();
        await story.save();

        res.json(story);
    } catch (error) {
        console.error('Error in update story:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// publish story
router.get('/:id/publish', auth, async (req, res) => {
    try {
        const story = await Story.findById(req.params.id);
        if (!story) {
            return res.status(404).json({ error: 'Story not found' });
        }

        // Compare ObjectIds directly
        if (!story.author.equals(req.user.userId)) {
            return res.status(403).json({ error: 'Not authorized' });
        }

        story.status = 'published';
        await story.save();
        res.json({ message: 'Story published' });
    } catch (error) {
        console.error('Error in delete story:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Delete story
router.delete('/:id', auth, async (req, res) => {
    try {
        const story = await Story.findById(req.params.id);
        if (!story) {
            return res.status(404).json({ error: 'Story not found' });
        }

        // Compare ObjectIds directly
        if (!story.author.equals(req.user.userId)) {
            return res.status(403).json({ error: 'Not authorized' });
        }

        await story.deleteOne();
        res.json({ message: 'Story deleted' });
    } catch (error) {
        console.error('Error in delete story:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get user's stories
router.get('/user/stories', auth, async (req, res) => {
    try {
        const stories = await Story.find({ author: req.user.userId })
            .sort({ createdAt: -1 });

        // Get all story IDs
        const storyIds = stories.map(story => story._id);

        // Count comments for these stories
        const commentCount = await Comment.countDocuments({ story: { $in: storyIds } });

        // Calculate statistics
        const stats = {
            totalStories: stories.length,
            publishedStories: stories.filter(story => story.status === 'published').length,
            draftStories: stories.filter(story => story.status === 'draft').length,
            totalViews: stories.reduce((sum, story) => sum + (story.views || 0), 0),
            totalLikes: stories.reduce((sum, story) => sum + (story.likes?.length || 0), 0),
            totalComments: commentCount
        };

        // Populate author data for each story
        const populatedStories = await Promise.all(
            stories.map(story => story.populateAuthor())
        );

        res.json({
            stats,
            stories: populatedStories
        });
    } catch (error) {
        console.error('Error in get user stories:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get story for editing
router.get('/:id/edit', auth, async (req, res) => {
    try {
        const story = await Story.findById(req.params.id);

        if (!story) {
            return res.status(404).json({ error: 'Story not found' });
        }

        // Compare ObjectIds directly
        if (!story.author.equals(req.user.userId)) {
            return res.status(403).json({ error: 'Not authorized' });
        }

        res.json(story);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Toggle like on a story
router.post('/:id/like', auth, async (req, res) => {
    try {
        const story = await Story.findById(req.params.id);
        if (!story) {
            return res.status(404).json({ error: 'Story not found' });
        }

        const likeIndex = story.likes.indexOf(req.user.userId);
        if (likeIndex === -1) {
            // Like the story
            story.likes.push(req.user.userId);
        } else {
            // Unlike the story
            story.likes.splice(likeIndex, 1);
        }

        await story.save();
        res.json({ likes: story.likes });
    } catch (error) {
        console.error('Error toggling story like:', error);
        res.status(500).json({ error: 'Failed to update story like' });
    }
});

// Add comment to story
router.post('/:id/comment', auth, async (req, res) => {
    try {
        const { content } = req.body;
        const story = await Story.findById(req.params.id);

        if (!story) {
            return res.status(404).json({ error: 'Story not found' });
        }

        story.comments.push({
            user: req.user,
            content
        });

        await story.save();
        res.json(story);
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router; 