'use client';

import { useState, useEffect } from 'react';
import axios from 'axios';
import StoryCard from '@/components/stories/StoryCard';
import { storiesApi } from '@/services/api';
import LoadingSpinner from '@/components/ui/LoadingSpinner';

export default function Stories() {
  const [stories, setStories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [popularTags, setPopularTags] = useState([]);

  useEffect(() => {
    const fetchStories = async () => {
      try {
        setLoading(true);
        const response = await storiesApi.getAll();

        setStories(response?.data?.stories || []);

        // Extract unique tags for filter
        const tags = response.data.stories
          .flatMap(story => story.tags || [])
          .filter((tag, index, self) => tag && self.indexOf(tag) === index);

        setPopularTags(tags);
        setError(null);
      } catch (err) {
        console.error('Error fetching stories:', err);
        setError('Failed to load stories. Please try again later.');
      } finally {
        setLoading(false);
      }
    };

    fetchStories();
  }, []);

  // Filter stories based on search term and selected tag
  const filteredStories = stories.filter(story => {
    const matchesSearch = searchTerm === '' ||
      story.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      story.excerpt.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesTag = selectedTag === '' ||
      (story.tags && story.tags.includes(selectedTag));

    return matchesSearch && matchesTag;
  });

  return (
    <div className="container py-5 page-transition">
      <h1 className="mb-4 text-center">Explore Stories</h1>
      <p className="text-muted text-center mb-5">Discover a world of stories written by our community</p>

      <div className="row mb-5">
        <div className="col-md-8">
          <div className="input-group">
            <span className="input-group-text bg-transparent border-end-0">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-search" viewBox="0 0 16 16">
                <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001q.044.06.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1 1 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0" />
              </svg>
            </span>
            <input
              type="text"
              className="form-control border-start-0"
              placeholder="Search stories..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
        <div className="col-md-4">
          <select
            className="form-select"
            value={selectedTag}
            onChange={(e) => setSelectedTag(e.target.value)}
          >
            <option value="">All Categories</option>
            {popularTags.map(tag => (
              <option key={tag} value={tag}>{tag}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <div className="alert alert-warning" role="alert">
          {error}
        </div>
      ) : filteredStories.length === 0 ? (
        <div className="text-center py-5">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-search fs-1 text-muted mb-3 d-block" viewBox="0 0 16 16">
            <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001q.044.06.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1 1 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0" />
          </svg>
          <h3 className="h5 mb-3">No stories found</h3>
          <p className="text-muted">
            We couldn't find any stories matching your search criteria.
          </p>
          <button
            className="btn btn-outline-primary"
            onClick={() => {
              setSearchTerm('');
              setSelectedTag('');
            }}
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="row g-4">
          {filteredStories.map(story => (
            <div key={story._id} className="col-md-6 col-lg-4">
              <StoryCard story={story} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}