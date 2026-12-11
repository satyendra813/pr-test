'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { useAuth } from '@/context/AuthContext';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import StoryList from '@/components/dashboard/StoryList';
import DashboardStats from '@/components/dashboard/DashboardStats';
import { storiesApi } from '@/services/api';

export default function Dashboard() {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const [stories, setStories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const router = useRouter();

  useEffect(() => {
    // Redirect if not authenticated after auth loading is complete
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [isAuthenticated, authLoading, router]);

  const fetchUserStories = async () => {
    if (!isAuthenticated) return;

    try {
      setLoading(true);
      const response = await storiesApi.getUserStories();

      setStories(response.data);
      setError(null);
    } catch (err) {
      console.error('Error fetching user stories:', err);
      setError('Failed to load your stories. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {

    fetchUserStories();
  }, [isAuthenticated]);

  const handleDeleteStory = async (storyId) => {
    if (window.confirm('Are you sure you want to delete this story? This action cannot be undone.')) {
      try {
        const response = await storiesApi.delete(storyId);

        // Update stories list after deletion
        fetchUserStories()
      } catch (err) {
        console.error('Error deleting story:', err);
        alert('Failed to delete the story. Please try again.');
      }
    }
  };

  const handlePublishStory = async (storyId) => {
    if (window.confirm('Are you sure you want to publish this story? This action cannot be undone.')) {
      try {
        await storiesApi.publish(storyId);
        // Refresh stories list after publishing
        fetchUserStories();
      } catch (err) {
        console.error('Error publishing story:', err);
        alert('Failed to publish the story. Please try again.');
      }
    }
  };

  if (authLoading) {
    return <LoadingSpinner />;
  }

  if (!isAuthenticated) {
    return null; // Will redirect in useEffect
  }

  return (
    <div className="container py-5 page-transition">
      <div className="d-flex justify-content-between align-items-center mb-4">
        <h1 className="mb-0">My Dashboard</h1>
        <Link href="/create-story" className="btn btn-primary">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-plus-lg me-2" viewBox="0 0 16 16">
            <path fillRule="evenodd" d="M8 2a.5.5 0 0 1 .5.5v5h5a.5.5 0 0 1 0 1h-5v5a.5.5 0 0 1-1 0v-5h-5a.5.5 0 0 1 0-1h5v-5A.5.5 0 0 1 8 2" />
          </svg>
          New Story
        </Link>
      </div>

      <p className="text-muted mb-5">Welcome back, {user?.name}! Manage your stories and view your stats.</p>

      <div className="row mb-5">
        <div className="col-12">
          <DashboardStats stats={stories.stats || {}} />
        </div>
      </div>

      <div className="card dashboard-section shadow-sm">
        <div className="card-body">
          <h2 className="h4 mb-4">My Stories</h2>

          {loading ? (
            <LoadingSpinner />
          ) : error ? (
            <div className="alert alert-warning" role="alert">
              {error}
            </div>
          ) : stories.length === 0 ? (
            <div className="text-center py-5">
              <div className="mb-3">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-journal-text fs-1 text-muted" viewBox="0 0 16 16">
                  <path d="M5 10.5a.5.5 0 0 1 .5-.5h2a.5.5 0 0 1 0 1h-2a.5.5 0 0 1-.5-.5m0-2a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0 1-.5-.5m0-2a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0 1-.5-.5m0-2a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0 1-.5-.5" />
                  <path d="M3 0h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-1h1v1a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V2a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v1H1V2a2 2 0 0 1 2-2" />
                  <path d="M1 5v-.5a.5.5 0 0 1 1 0V5h.5a.5.5 0 0 1 0 1h-2a.5.5 0 0 1 0-1zm0 3v-.5a.5.5 0 0 1 1 0V8h.5a.5.5 0 0 1 0 1h-2a.5.5 0 0 1 0-1zm0 3v-.5a.5.5 0 0 1 1 0v.5h.5a.5.5 0 0 1 0 1h-2a.5.5 0 0 1 0-1z" />
                </svg>
              </div>
              <h3 className="h5 mb-3">No stories yet</h3>
              <p className="text-muted mb-4">You haven't created any stories yet. Start writing your first story!</p>
              <Link href="/create-story" className="btn btn-primary">
                Create Your First Story
              </Link>
            </div>
          ) : (
            <StoryList stories={stories.stories || []} onDelete={handleDeleteStory} onPublish={handlePublishStory} />
          )}
        </div>
      </div>
    </div>
  );
}