'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import axios from 'axios';
import StoryCard from '@/components/stories/StoryCard';
import { storiesApi } from '@/services/api';
import LoadingSpinner from '@/components/ui/LoadingSpinner';

export default function FeaturedStories() {
  const [stories, setStories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchFeaturedStories = async () => {
      try {
        setLoading(true);
        const response = await storiesApi.getFeaturedStories();
        setStories(response.data);

        setError(null);
      } catch (err) {
        console.error('Error fetching featured stories:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchFeaturedStories();
  }, []);

  if (loading) {
    return <LoadingSpinner />;
  }

  if (error) {
    return (
      <div className="alert alert-warning\" role="alert">
        {error}
      </div>
    );
  }

  return (
    <div className="row g-4">
      {stories.map(story => (
        <div key={story.id} className="col-md-6 col-lg-4">
          <StoryCard story={story} />
        </div>
      ))}
    </div>
  );
}