'use client';

import { useState, useEffect } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { commentsApi } from '@/services/api';

export default function CommentSection({ storyId, isAuthenticated }) {
    const [comments, setComments] = useState([]);
    const [newComment, setNewComment] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        fetchComments();
    }, [storyId]);

    const fetchComments = async () => {
        try {
            setLoading(true);
            const response = await commentsApi.getByStoryId(storyId);
            setComments(response.data);
            setError(null);
        } catch (error) {
            console.error('Error fetching comments:', error);
            setError('Failed to load comments');
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!newComment.trim()) return;

        setIsSubmitting(true);
        try {
            const response = await commentsApi.add({
                content: newComment,
                storyId
            });
            setComments(prevComments => [response.data, ...prevComments]);
            setNewComment('');
        } catch (error) {
            console.error('Error submitting comment:', error);
            setError('Failed to post comment');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleLike = async (commentId) => {
        try {
            const response = await commentsApi.toggleLike(commentId);
            setComments(prevComments =>
                prevComments.map(comment =>
                    comment._id === commentId
                        ? { ...comment, likes: response.data.likes }
                        : comment
                )
            );
        } catch (error) {
            console.error('Error toggling like:', error);
        }
    };

    const handleDelete = async (commentId) => {
        try {
            await commentsApi.delete(commentId);
            setComments(prevComments =>
                prevComments.filter(comment => comment._id !== commentId)
            );
        } catch (error) {
            console.error('Error deleting comment:', error);
            setError('Failed to delete comment');
        }
    };

    if (loading) {
        return <div className="text-center py-4">Loading comments...</div>;
    }

    return (
        <div id="comment-section" className="card border-0 shadow-sm">
            <div className="card-body">
                <h3 className="h5 mb-4">
                    Comments ({comments.length})
                </h3>

                {error && (
                    <div className="alert alert-danger mb-4" role="alert">
                        {error}
                    </div>
                )}

                {/* Add Comment Form */}
                {isAuthenticated ? (
                    <form onSubmit={handleSubmit} className="mb-4">
                        <div className="mb-3">
                            <textarea
                                className="form-control"
                                rows="3"
                                placeholder="Share your thoughts about this story..."
                                value={newComment}
                                onChange={(e) => setNewComment(e.target.value)}
                                disabled={isSubmitting}
                            />
                        </div>
                        <div className="d-flex justify-content-end">
                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={isSubmitting || !newComment.trim()}
                            >
                                {isSubmitting ? (
                                    <>
                                        <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                                        Posting...
                                    </>
                                ) : (
                                    'Post Comment'
                                )}
                            </button>
                        </div>
                    </form>
                ) : (
                    <div className="alert alert-info mb-4">
                        <svg className='me-2' xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" calss="bi bi-info-circle" viewBox="0 0 16 16">
                            <path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16" />
                            <path d="m8.93 6.588-2.29.287-.082.38.45.083c.294.07.352.176.288.469l-.738 3.468c-.194.897.105 1.319.808 1.319.545 0 1.178-.252 1.465-.598l.088-.416c-.2.176-.492.246-.686.246-.275 0-.375-.193-.304-.533zM9 4.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0" />
                        </svg>
                        Please <a href="/login" className="alert-link">login</a> to leave a comment.
                    </div>
                )}

                {/* Comments List */}
                <div className="comments-list">
                    {comments.length === 0 ? (
                        <div className="text-center py-4 text-muted">
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-chat-square-text fs-1 mb-3 d-block" viewBox="0 0 16 16">
                                <path d="M0 2a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.5a1 1 0 0 0-.8.4l-1.9 2.533a1 1 0 0 1-1.6 0L5.3 12.4a1 1 0 0 0-.8-.4H2a2 2 0 0 1-2-2zm3.5 1a.5.5 0 0 0 0 1h9a.5.5 0 0 0 0-1zm0 2.5a.5.5 0 0 0 0 1h9a.5.5 0 0 0 0-1zm0 2.5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 0-1z" />
                            </svg>
                            <p>No comments yet. Be the first to share your thoughts!</p>
                        </div>
                    ) : (
                        comments.map(comment => (
                            <CommentItem
                                key={comment._id}
                                comment={comment}
                                onLike={() => handleLike(comment._id)}
                                onDelete={() => handleDelete(comment._id)}
                                isAuthenticated={isAuthenticated}
                            />
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}

function CommentItem({ comment, onLike, onDelete, isAuthenticated }) {
    const [isLiked, setIsLiked] = useState(false);
    const [likeCount, setLikeCount] = useState(comment.likes?.length || 0);
    const formattedDate = formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true });

    const handleLike = () => {
        if (!isAuthenticated) return;
        setIsLiked(!isLiked);
        setLikeCount(prev => isLiked ? prev - 1 : prev + 1);
        onLike();
    };

    return (
        <div className="comment-item border-bottom pb-3 mb-3">
            <div className="d-flex">
                <div
                    className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center me-3"
                    style={{ width: '40px', height: '40px', fontSize: '0.9rem', flexShrink: 0 }}
                >
                    {comment.author.name.charAt(0)}
                </div>
                <div className="flex-grow-1">
                    <div className="d-flex justify-content-between align-items-start mb-2">
                        <div>
                            <h6 className="mb-0">{comment.author.name}</h6>
                            <small className="text-muted">{formattedDate}</small>
                        </div>
                        {isAuthenticated && comment.author._id === localStorage.getItem('userId') && (
                            <button
                                className="btn btn-sm btn-outline-danger"
                                onClick={onDelete}
                            >
                                Delete
                            </button>
                        )}
                    </div>
                    <p className="mb-2">{comment.content}</p>
                    <div className="d-flex align-items-center gap-3">
                        <button
                            className={`btn btn-sm ${isLiked ? 'btn-danger' : 'btn-outline-danger'} d-flex align-items-center`}
                            onClick={handleLike}
                            disabled={!isAuthenticated}
                        >
                            <svg className='me-2' xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" calss="bi bi-heart-fill me-1" viewBox="0 0 16 16">
                                <path fillRule="evenodd" d="M8 1.314C12.438-3.248 23.534 4.735 8 15-7.534 4.736 3.562-3.248 8 1.314" />
                            </svg>
                            <span>{likeCount}</span>
                        </button>
                        {/* <button
                            className="btn btn-sm btn-outline-secondary"
                            disabled={!isAuthenticated}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-reply me-1" viewBox="0 0 16 16">
                                <path d="M5.921 11.9 1.353 8.62a.72.72 0 0 1 0-1.238L5.921 4.1A.716.716 0 0 1 7 4.719V6c1.5 0 6 0 7 8-2.5-4.5-7-4-7-4v1.281c0 .56-.606.898-1.079.62z" />
                            </svg>
                            Reply
                        </button> */}
                    </div>
                </div>
            </div>
        </div>
    );
}