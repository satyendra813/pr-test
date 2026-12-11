"use client";

import { useState, useEffect, useRef } from "react";
import { formatDistanceToNow } from "date-fns";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { storiesApi } from '@/services/api';
import AudioPlayer from "@/components/stories/AudioPlayer";
import CommentSection from '@/components/stories/CommentSection';
import StoryInteractions from '@/components/stories/StoryInteractions';
import ShareModal from '@/components/stories/ShareModal';
import { useAuth } from "@/context/AuthContext";


export default function StoryPage({ params }) {
	const storyId = params.id;
	const [story, setStory] = useState(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(null);
	const [isLiked, setIsLiked] = useState(false);
	const [likeCount, setLikeCount] = useState(0);
	const [comments, setComments] = useState([]);
	const [showShareModal, setShowShareModal] = useState(false);
	const contentRef = useRef(null);
	const { user, isAuthenticated } = useAuth();
	const imagesInsertedRef = useRef(false);

	useEffect(() => {
		const fetchStory = async () => {
			try {
				setLoading(true);
				const response = await storiesApi.getById(storyId);
				setStory(response.data);
				setLikeCount(response.data.likes?.length || 0);
				setIsLiked(response.data.likes?.includes(user?._id) || false);
				setError(null);
			} catch (err) {
				console.error("Error fetching story:", err);
				setError("Failed to load the story. Please try again later.");
			} finally {
				setLoading(false);
			}
		};

		fetchStory();
	}, [storyId, user?._id]);

	const handleLike = async () => {
		if (!isAuthenticated) {
			// Redirect to login or show login modal
			return;
		}

		try {
			const response = await storiesApi.toggleLike(storyId);
			setIsLiked(!isLiked);
			setLikeCount(prev => isLiked ? prev - 1 : prev + 1);
		} catch (error) {
			console.error('Error toggling like:', error);
			// Optionally show error message to user
		}
	};

	const handleShare = () => {
		setShowShareModal(true);
	};

	useEffect(() => {
		// Insert AI-generated images into story content
		if (story && contentRef.current && !imagesInsertedRef.current) {
			const contentDiv = contentRef.current;
			const paragraphs = contentDiv.querySelectorAll("p");

			// Remove any existing story images first
			const existingImages = contentDiv.querySelectorAll('.story-image-inline');
			existingImages.forEach(img => img.remove());

			if (paragraphs.length > 0 && story.images && story.images.length > 0) {
				// Calculate content length
				const contentLength = story.content.length;

				// Determine number of images to use based on content length
				let numImagesToUse;
				if (contentLength < 1000) {
					numImagesToUse = 1; // Short content: 1 image
				} else if (contentLength < 2000) {
					numImagesToUse = 2; // Medium content: 2 images
				} else {
					numImagesToUse = Math.min(3, story.images.length); // Long content: max 3 images
				}

				// Calculate approximate positions to insert images
				const insertPositions = [];
				const paragraphCount = paragraphs.length;

				// Spread images throughout the content
				for (let i = 0; i < numImagesToUse; i++) {
					// For short content, place image in the middle
					if (numImagesToUse === 1) {
						const position = Math.floor(paragraphCount / 2);
						if (position > 0 && position < paragraphCount) {
							insertPositions.push({
								index: position,
								image: story.images[0],
							});
						}
					} else {
						// For multiple images, spread them evenly
						const position = Math.floor(
							((i + 1) * paragraphCount) / (numImagesToUse + 1)
						);
						if (position > 0 && position < paragraphCount) {
							insertPositions.push({
								index: position,
								image: story.images[i],
							});
						}
					}
				}

				// Insert images
				insertPositions.forEach(({ index, image }) => {
					const paragraph = paragraphs[index];
					const imgElement = document.createElement("img");
					imgElement.src = image.url;
					imgElement.alt = "Story illustration";

					// Adjust image size based on content length
					let imageSize = 'medium';
					if (contentLength < 1000) {
						imageSize = 'large'; // Larger image for short content
					} else if (contentLength > 3000) {
						imageSize = 'small'; // Smaller images for very long content
					}

					imgElement.className = `story-image-inline float-${image.position || "center"} size-${imageSize}`;

					paragraph.parentNode.insertBefore(imgElement, paragraph);
				});

				// Mark images as inserted
				imagesInsertedRef.current = true;
			}
		}

		// Cleanup function
		return () => {
			if (contentRef.current) {
				const existingImages = contentRef.current.querySelectorAll('.story-image-inline');
				existingImages.forEach(img => img.remove());
				imagesInsertedRef.current = false;
			}
		};
	}, [story]);

	if (loading) {
		return <LoadingSpinner />;
	}

	if (error) {
		return (
			<div className="container py-5">
				<div className="alert alert-warning" role="alert">
					{error}
				</div>
			</div>
		);
	}

	if (!story) {
		return (
			<div className="container py-5">
				<div className="alert alert-warning" role="alert">
					Story not found
				</div>
			</div>
		);
	}

	const formattedDate = formatDistanceToNow(new Date(story.createdAt), {
		addSuffix: true,
	});

	return (
		<div className="container py-5 page-transition">
			<div className="row justify-content-center">
				<div className="col-lg-10">
					{/* Cover image */}
					<div
						className="rounded-3 overflow-hidden mb-4 position-relative"
						style={{
							height: "400px",
							backgroundImage: `linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.3)), url(${story.coverImage})`,
							backgroundSize: "cover",
							backgroundPosition: "center",
						}}
					>
						<div className="position-absolute bottom-0 start-0 w-100 p-4 p-md-5 text-white">
							<h1 className="display-4 mb-3">{story.title}</h1>
							<div className="d-flex align-items-center">
								<div className="me-3">
									<div
										className="rounded-circle bg-white"
										style={{
											width: "50px",
											height: "50px",
											display: "flex",
											alignItems: "center",
											justifyContent: "center",
											fontSize: "1.5rem",
											color: "var(--primary)",
										}}
									>
										{story.author.name.charAt(0)}
									</div>
								</div>
								<div>
									<div className="fw-bold">{story.author.name}</div>
									<div className="small">
										{formattedDate} · {story.readTime} read
									</div>
								</div>
							</div>
						</div>
					</div>

					<StoryInteractions
						isLiked={isLiked}
						likeCount={likeCount}
						commentCount={story?.commentCount || 0}
						onLike={handleLike}
						onComment={() => document.getElementById('comment-section').scrollIntoView({ behavior: 'smooth' })}
						onShare={handleShare}
					/>

					{/* Audio player */}
					<AudioPlayer audioUrl={story.audioUrl} />

					{/* Story content */}
					<div className="story-content-wrapper bg-body card shadow-sm border-0 p-4 p-md-5 mb-4">
						<div ref={contentRef} className="story-content">
							{story.content.split("\n\n").map((paragraph, index) => (
								<p key={index}>{paragraph}</p>
							))}
						</div>
					</div>

					{/* Tags */}
					{story.tags && story.tags.length > 0 && (
						<div className="mb-4">
							{story.tags.map((tag) => (
								<span
									key={tag}
									className="badge bg-secondary bg-opacity-10 text-secondary me-2 mb-2 py-2 px-3"
								>
									#{tag}
								</span>
							))}
						</div>
					)}

					{/* Author info */}
					<div className="card border-0 shadow-sm p-4 mb-4">
						<div className="d-flex">
							<div
								className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center me-3"
								style={{ width: "60px", height: "60px", fontSize: "1.5rem" }}
							>
								{story.author.name.charAt(0)}
							</div>
							<div>
								<h5 className="mb-1">Written by {story.author.name}</h5>
								<p className="text-muted mb-0">
									Author of stories that blend reality with mysticism
								</p>
							</div>
						</div>
					</div>

					{/* Comments Section */}
					<CommentSection
						storyId={storyId}
						isAuthenticated={isAuthenticated}
					/>
				</div>
			</div>
			<ShareModal show={showShareModal} onHide={() => setShowShareModal(false)} story={story} />
		</div>
	);
}
