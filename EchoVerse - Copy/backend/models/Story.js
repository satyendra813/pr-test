const mongoose = require('mongoose');
const UserService = require('../services/userService');

const storySchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },
    content: {
        type: String,
        required: true
    },
    excerpt: {
        type: String,
        required: true,
        maxlength: 500
    },
    coverImage: {
        type: String,
    },
    author: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    status: {
        type: String,
        enum: ['draft', 'published'],
        default: 'draft'
    },
    tags: [{
        type: String,
        trim: true
    }],
    views: {
        type: Number,
        default: 0
    },
    likes: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    comments: [{
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true
        },
        content: {
            type: String,
            required: true
        },
        createdAt: {
            type: Date,
            default: Date.now
        }
    }],
    audioUrl: {
        type: String
    },
    images: [{
        url: {
            type: String,
            required: true
        },
        position: {
            type: String,
            required: true
        }
    }],
    readTime: {
        type: String,
        required: false
    },
    isFeatured: {
        type: Boolean,
        default: false
    },
    lastEdited: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Calculate read time before saving
storySchema.pre('save', function (next) {
    if (this.isModified('content')) {
        const wordsPerMinute = 200;
        const wordCount = this.content.split(/\s+/).length;
        const minutes = Math.ceil(wordCount / wordsPerMinute);
        this.readTime = `${minutes} min read`;
    }
    next();
});

// Custom populate method for author
storySchema.methods.populateAuthor = async function () {
    try {
        const author = await UserService.getUserById(this.author);
        this.author = author;
        return this;
    } catch (error) {
        console.error('Error populating author:', error);
        throw error;
    }
};

// Add indexes for better query performance
storySchema.index({ title: 'text', content: 'text' });
storySchema.index({ tags: 1 });
storySchema.index({ author: 1 });
storySchema.index({ status: 1 });
storySchema.index({ isFeatured: 1 });

// Add virtual field for comment count
storySchema.virtual('commentCount', {
    ref: 'Comment',
    localField: '_id',
    foreignField: 'story',
    count: true
});

module.exports = mongoose.model('Story', storySchema); 