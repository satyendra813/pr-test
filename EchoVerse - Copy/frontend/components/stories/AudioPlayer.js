"use client";

import { useState, useRef, useEffect } from "react";

export default function AudioPlayer({ audioUrl }) {
	const [isPlaying, setIsPlaying] = useState(false);
	const [currentTime, setCurrentTime] = useState(0);
	const [duration, setDuration] = useState(0);
	const [error, setError] = useState(null);
	const [isLoading, setIsLoading] = useState(false);
	const audioRef = useRef(null);

	useEffect(() => {
		// Create audio element
		const audio = new Audio();
		audioRef.current = audio;

		// Set the audio source immediately to load metadata
		if (audioUrl) {
			console.log("Setting audio source to:", audioUrl);
			audio.src = audioUrl;
			audio.preload = "metadata"; // Only load metadata, not the entire file
		}

		// Add event listeners
		audio.addEventListener("loadedmetadata", () => {
			console.log("Audio metadata loaded:", audio.duration);
			setDuration(audio.duration);
			setError(null);
		});

		audio.addEventListener("timeupdate", () => {
			setCurrentTime(audio.currentTime);
		});

		audio.addEventListener("ended", () => {
			console.log("Audio playback ended");
			setIsPlaying(false);
			setCurrentTime(0);
		});

		audio.addEventListener("error", (e) => {
			console.error("Audio error:", e.target.error);
			setError("Failed to load audio");
			setIsPlaying(false);
			setIsLoading(false);
		});

		audio.addEventListener("canplaythrough", () => {
			console.log("Audio can play through");
			setIsLoading(false);
		});

		audio.addEventListener("loadstart", () => {
			console.log("Audio loading started");
		});

		audio.addEventListener("waiting", () => {
			setIsLoading(true);
		});

		audio.addEventListener("playing", () => {
			setIsLoading(false);
		});

		return () => {
			audio.pause();
			audio.src = "";
			audio.removeAttribute("src");
		};
	}, [audioUrl]);

	const togglePlayPause = async () => {
		try {
			const audio = audioRef.current;

			if (isPlaying) {
				console.log("Pausing audio");
				audio.pause();
				setIsPlaying(false);
			} else {
				console.log("Attempting to play audio");

				// If audio is not ready, wait for it
				if (audio.readyState < 3) { // HAVE_FUTURE_DATA
					setIsLoading(true);

					// Wait for audio to be ready to play
					await new Promise((resolve, reject) => {
						const handleCanPlay = () => {
							audio.removeEventListener("canplaythrough", handleCanPlay);
							audio.removeEventListener("error", handleError);
							resolve();
						};

						const handleError = (e) => {
							audio.removeEventListener("canplaythrough", handleCanPlay);
							audio.removeEventListener("error", handleError);
							reject(e);
						};

						audio.addEventListener("canplaythrough", handleCanPlay);
						audio.addEventListener("error", handleError);
					});
				}

				await audio.play();
				setIsPlaying(true);
				setIsLoading(false);
			}
		} catch (err) {
			console.error("Error playing audio:", err);
			setError("Failed to play audio");
			setIsPlaying(false);
			setIsLoading(false);
		}
	};

	const handleSeek = (e) => {
		const newTime = e.target.value;
		setCurrentTime(newTime);
		if (audioRef.current) {
			audioRef.current.currentTime = newTime;
		}
	};

	// Format time to MM:SS
	const formatTime = (time) => {
		const minutes = Math.floor(time / 60);
		const seconds = Math.floor(time % 60);
		return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
	};

	if (error) {
		return (
			<div className="audio-player mb-4">
				<div className="alert alert-warning mb-0">
					<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-exclamation-triangle me-2" viewBox="0 0 16 16">
						<path d="M8.982 1.566a1.13 1.13 0 0 0-1.96 0L.165 13.233c-.457.778.091 1.767.98 1.767h13.713c.889 0 1.438-.99.98-1.767zM8 5c.535 0 .954.462.9.995l-.35 3.507a.552.552 0 0 1-1.1 0L7.1 5.995A.905.905 0 0 1 8 5m.002 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2" />
					</svg>
					Audio playback is not available for this story.
				</div>
			</div>
		);
	}

	return (
		<div className="audio-player mb-4">
			<div className="d-flex align-items-center">
				<button
					className={`btn ${isPlaying ? "btn-secondary" : "btn-primary"} me-3`}
					onClick={togglePlayPause}
					disabled={isLoading}
					aria-label={isPlaying ? "Pause" : "Play"}
				>
					{isLoading ? (
						<div className="spinner-border spinner-border-sm" role="status">
							<span className="visually-hidden">Loading...</span>
						</div>
					) : isPlaying ? (
						<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-pause-fill" viewBox="0 0 16 16">
							<path d="M5.5 3.5A1.5 1.5 0 0 1 7 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5m5 0A1.5 1.5 0 0 1 12 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5" />
						</svg>
					) : (
						<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-play-fill" viewBox="0 0 16 16">
							<path d="m11.596 8.697-6.363 3.692c-.54.313-1.233-.066-1.233-.697V4.308c0-.63.692-1.01 1.233-.696l6.363 3.692a.802.802 0 0 1 0 1.393" />
						</svg>
					)}
				</button>

				<div className="flex-grow-1">
					<div className="d-flex justify-content-between small text-muted mb-1">
						<span>{formatTime(currentTime)}</span>
						<span>{formatTime(duration)}</span>
					</div>
					<input
						type="range"
						className="form-range"
						min="0"
						max={duration || 100}
						step="1"
						value={currentTime}
						onChange={handleSeek}
					/>
				</div>
			</div>
			<div className="mt-2 text-center">
				<small className="text-muted">
					<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-volume-up me-1" viewBox="0 0 16 16">
						<path d="M11.536 14.01A8.47 8.47 0 0 0 14.026 8a8.47 8.47 0 0 0-2.49-6.01l-.708.707A7.48 7.48 0 0 1 13.025 8c0 2.071-.84 3.946-2.197 5.303z" />
						<path d="M10.121 12.596A6.48 6.48 0 0 0 12.025 8a6.48 6.48 0 0 0-1.904-4.596l-.707.707A5.48 5.48 0 0 1 11.025 8a5.48 5.48 0 0 1-1.61 3.89z" />
						<path d="M10.025 8a4.5 4.5 0 0 1-1.318 3.182L8 10.475A3.5 3.5 0 0 0 9.025 8c0-.966-.392-1.841-1.025-2.475l.707-.707A4.5 4.5 0 0 1 10.025 8M7 4a.5.5 0 0 0-.812-.39L3.825 5.5H1.5A.5.5 0 0 0 1 6v4a.5.5 0 0 0 .5.5h2.325l2.363 1.89A.5.5 0 0 0 7 12zM4.312 6.39 6 5.04v5.92L4.312 9.61A.5.5 0 0 0 4 9.5H2v-3h2a.5.5 0 0 0 .312-.11" />
					</svg>
					Listen to this story in Indian accent
				</small>
			</div>
		</div>
	);
}