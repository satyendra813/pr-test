'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { useAuth } from '@/context/AuthContext';
import { storiesApi } from '@/services/api';
import LoadingSpinner from '@/components/ui/LoadingSpinner';

export default function CreateStory() {
  const { register, handleSubmit, formState: { errors } } = useForm();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const { isAuthenticated, loading: authLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    // Redirect if not authenticated after auth loading is complete
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [isAuthenticated, authLoading, router]);

  const onSubmit = async (data) => {
    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const response = await storiesApi.create(data);
      // Redirect to the newly created story
      router.push(`/stories/${response.data._id}`);
    } catch (error) {
      console.error('Error creating story:', error);
      setErrorMessage(error.response?.data?.message || 'Failed to create story. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const saveAsDraft = async (data) => {
    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const response = await storiesApi.saveDraft(data);

      // Redirect to dashboard after saving draft
      router.push('/dashboard');
    } catch (error) {
      console.error('Error saving draft:', error);
      setErrorMessage(error.response?.data?.message || 'Failed to save draft. Please try again.');
    } finally {
      setIsSubmitting(false);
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
      <div className="row justify-content-center">
        <div className="col-lg-10">
          <div className="card border-0 shadow-sm">
            <div className="card-body p-4 p-md-5">
              <h1 className="h3 mb-4 text-center">Create a New Story</h1>

              {errorMessage && (
                <div className="alert alert-danger" role="alert">
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)}>
                <div className="mb-4">
                  <label htmlFor="title" className="form-label">Title</label>
                  <input
                    type="text"
                    className={`form-control ${errors.title ? 'is-invalid' : ''}`}
                    id="title"
                    placeholder="Enter a captivating title"
                    {...register('title', {
                      required: 'Title is required',
                      minLength: {
                        value: 5,
                        message: 'Title must be at least 5 characters'
                      },
                      maxLength: {
                        value: 100,
                        message: 'Title cannot exceed 100 characters'
                      }
                    })}
                  />
                  {errors.title && (
                    <div className="invalid-feedback">
                      {errors.title.message}
                    </div>
                  )}
                </div>

                <div className="mb-4">
                  <label htmlFor="content" className="form-label">Story Content</label>
                  <div className="form-text mb-2">
                    Write your story here. AI will automatically generate images based on your content.
                  </div>
                  <textarea
                    className={`form-control ${errors.content ? 'is-invalid' : ''}`}
                    id="content"
                    rows="12"
                    placeholder="Once upon a time..."
                    {...register('content', {
                      required: 'Content is required',
                      minLength: {
                        value: 10,
                        message: 'Story must be at least 100 characters'
                      }
                    })}
                  ></textarea>
                  {errors.content && (
                    <div className="invalid-feedback">
                      {errors.content.message}
                    </div>
                  )}
                </div>

                <div className="mb-4">
                  <label htmlFor="tags" className="form-label">Tags</label>
                  <input
                    type="text"
                    className="form-control"
                    id="tags"
                    placeholder="adventure, fantasy, travel (comma separated)"
                    {...register('tags')}
                  />
                  <div className="form-text">
                    Optional: Add tags to help readers discover your story
                  </div>
                </div>

                <div className="d-flex gap-2 justify-content-center mt-5">
                  <button
                    type="button"
                    className="btn btn-outline-primary px-4"
                    onClick={handleSubmit(saveAsDraft)}
                    disabled={isSubmitting}
                  >
                    Save as Draft
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary px-4"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-2\" role="status\" aria-hidden="true"></span>
                        Publishing...
                      </>
                    ) : (
                      'Publish Story'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}