const express = require('express');
const router = express.Router();
const Comment = require('../models/Comment');
const Story = require('../models/Story');
const auth = require('../middleware/auth');
const UserService = require('../services/userService');

// Get comments for a story
router.get('/story/:storyId', async (req, res) => {
    try {
        const comments = await Comment.find({
            story: req.params.storyId,
            parentComment: null // Only get top-level comments
        })
            .sort({ createdAt: -1 })
            .populate('author', 'name avatar');

        // Populate author data for each comment
        const populatedComments = await Promise.all(
            comments.map(async (comment) => {
                const authorData = await UserService.getUserById(comment.author._id);
                return {
                    ...comment.toObject(),
                    author: authorData
                };
            })
        );

        res.json(populatedComments);
    } catch (error) {
        console.error('Error fetching comments:', error);
        res.status(500).json({ error: 'Failed to fetch comments' });
    }
});

// Add a comment
router.post('/', auth, async (req, res) => {
    try {
        const { content, storyId, parentCommentId } = req.body;

        if (!content || !storyId) {
            return res.status(400).json({ error: 'Content and story ID are required' });
        }

        // Check if story exists
        const story = await Story.findById(storyId);
        if (!story) {
            return res.status(404).json({ error: 'Story not found' });
        }

        const comment = new Comment({
            content,
            author: req.user.userId,
            story: storyId,
            parentComment: parentCommentId || null
        });

        await comment.save();

        // If this is a reply, add it to parent comment's replies
        if (parentCommentId) {
            await Comment.findByIdAndUpdate(parentCommentId, {
                $push: { replies: comment._id }
            });
        }

        // Populate author data
        const authorData = await UserService.getUserById(comment.author);
        const populatedComment = {
            ...comment.toObject(),
            author: authorData
        };

        res.status(201).json(populatedComment);
    } catch (error) {
        console.error('Error adding comment:', error);
        res.status(500).json({ error: 'Failed to add comment' });
    }
});

// Like/Unlike a comment
router.post('/:commentId/like', auth, async (req, res) => {
    try {
        const comment = await Comment.findById(req.params.commentId);
        if (!comment) {
            return res.status(404).json({ error: 'Comment not found' });
        }

        const likeIndex = comment.likes.indexOf(req.user.userId);
        if (likeIndex === -1) {
            // Like the comment
            comment.likes.push(req.user.userId);
        } else {
            // Unlike the comment
            comment.likes.splice(likeIndex, 1);
        }

        await comment.save();
        res.json({ likes: comment.likes.length });
    } catch (error) {
        console.error('Error updating comment like:', error);
        res.status(500).json({ error: 'Failed to update comment like' });
    }
});

// Delete a comment
router.delete('/:commentId', auth, async (req, res) => {
    try {
        const comment = await Comment.findById(req.params.commentId);
        if (!comment) {
            return res.status(404).json({ error: 'Comment not found' });
        }

        // Check if user is the author
        if (comment.author.toString() !== req.user.userId) {
            return res.status(403).json({ error: 'Not authorized to delete this comment' });
        }

        // If this is a reply, remove it from parent comment's replies
        if (comment.parentComment) {
            await Comment.findByIdAndUpdate(comment.parentComment, {
                $pull: { replies: comment._id }
            });
        }

        // Delete all replies first
        await Comment.deleteMany({ parentComment: comment._id });

        // Delete the comment
        await comment.deleteOne();

        res.json({ message: 'Comment deleted successfully' });
    } catch (error) {
        console.error('Error deleting comment:', error);
        res.status(500).json({ error: 'Failed to delete comment' });
    }
});

module.exports = router; 