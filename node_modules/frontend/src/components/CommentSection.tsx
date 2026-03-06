import React, { useState, useEffect } from 'react';
import { CommentWithUser } from '../types/comment';
import { postsApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import CommentItem from './CommentItem';

interface CommentSectionProps {
  postId: string;
  initialCommentsCount: number;
}

const CommentSection: React.FC<CommentSectionProps> = ({ postId, initialCommentsCount }) => {
  const { user, token } = useAuth();
  const [comments, setComments] = useState<CommentWithUser[]>([]);
  const [commentContent, setCommentContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showRetry, setShowRetry] = useState(false);

  // Load initial comments
  useEffect(() => {
    loadComments();
  }, [postId]);

  const loadComments = async (loadMore = false) => {
    if (!token) return;

    setIsLoading(true);
    setError(null);
    setShowRetry(false);

    try {
      const tokenToUse = loadMore ? nextToken : null;
      const response = await postsApi.getComments(postId, token, {
        limit: 20,
        nextToken: tokenToUse || undefined,
      });

      if (loadMore) {
        setComments((prev) => [...prev, ...response.comments]);
      } else {
        setComments(response.comments);
      }

      setNextToken(response.nextToken);
      setHasMore(!!response.nextToken);
    } catch (err) {
      console.error('Error loading comments:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to load comments';
      
      // Provide user-friendly error messages based on error type (Requirement 9.1, 9.4)
      if (errorMessage.includes('404')) {
        setError('This post no longer exists.');
      } else if (errorMessage.includes('403')) {
        setError('You do not have permission to view these comments.');
      } else if (errorMessage.includes('500') || errorMessage.includes('network') || errorMessage.includes('Failed to fetch')) {
        setError('Unable to load comments due to a network issue. Please try again.');
        setShowRetry(true);
      } else if (errorMessage.includes('400')) {
        setError('Invalid request. Please refresh the page and try again.');
      } else {
        setError('Failed to load comments. Please try again.');
        setShowRetry(true);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const validateContent = (content: string): string | null => {
    const trimmed = content.trim();
    if (trimmed.length === 0) {
      return 'Comment cannot be empty';
    }
    if (trimmed.length > 500) {
      return 'Comment cannot exceed 500 characters';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!token || !user) return;

    // Validate input (Requirement 9.1)
    const error = validateContent(commentContent);
    if (error) {
      setValidationError(error);
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setValidationError(null);
    setShowRetry(false);

    try {
      const response = await postsApi.createComment(postId, commentContent, token);

      // Optimistic UI update: add the new comment to the list
      const newComment: CommentWithUser = {
        ...response.comment,
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
        },
      };

      setComments((prev) => [...prev, newComment]);
      setCommentContent('');
    } catch (err) {
      console.error('Error creating comment:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to create comment';
      
      // Provide user-friendly error messages based on error type (Requirement 9.1, 9.4)
      if (errorMessage.includes('400') || errorMessage.includes('validation')) {
        setValidationError('Your comment could not be posted. Please check your input and try again.');
      } else if (errorMessage.includes('404')) {
        setError('This post no longer exists.');
      } else if (errorMessage.includes('403')) {
        setError('You do not have permission to comment on this post.');
      } else if (errorMessage.includes('500') || errorMessage.includes('network') || errorMessage.includes('Failed to fetch')) {
        setError('Unable to post comment due to a network issue. Please try again.');
        setShowRetry(true);
      } else {
        setError('Failed to post comment. Please try again.');
        setShowRetry(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (!token) return;

    setError(null);
    setShowRetry(false);

    try {
      await postsApi.deleteComment(postId, commentId, token);

      // Update local state after successful deletion
      setComments((prev) => prev.filter((comment) => comment.id !== commentId));
    } catch (err) {
      console.error('Error deleting comment:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete comment';
      
      // Provide user-friendly error messages (Requirement 9.1, 9.4)
      if (errorMessage.includes('403')) {
        setError('You do not have permission to delete this comment.');
      } else if (errorMessage.includes('404')) {
        setError('This comment no longer exists.');
        // Remove from UI since it doesn't exist
        setComments((prev) => prev.filter((comment) => comment.id !== commentId));
      } else if (errorMessage.includes('500') || errorMessage.includes('network') || errorMessage.includes('Failed to fetch')) {
        setError('Unable to delete comment due to a network issue. Please try again.');
        setShowRetry(true);
      } else {
        setError('Failed to delete comment. Please try again.');
        setShowRetry(true);
      }
      
      throw err; // Re-throw so CommentItem can handle it
    }
  };

  const handleLoadMore = () => {
    loadComments(true);
  };

  const handleRetry = () => {
    setError(null);
    setShowRetry(false);
    loadComments();
  };

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setCommentContent(e.target.value);
    // Clear validation error when user starts typing
    if (validationError) {
      setValidationError(null);
    }
  };

  if (!user || !token) {
    return null;
  }

  return (
    <div className="comment-section">
      <div className="comment-section-header">
        <h3>Comments ({initialCommentsCount})</h3>
      </div>

      {/* Comment input form */}
      <form onSubmit={handleSubmit} className="comment-form">
        <textarea
          value={commentContent}
          onChange={handleContentChange}
          placeholder="Write a comment..."
          className="comment-textarea"
          disabled={isSubmitting}
          maxLength={500}
        />
        {validationError && (
          <div className="comment-validation-error">{validationError}</div>
        )}
        <div className="comment-form-footer">
          <span className="comment-char-count">
            {commentContent.length}/500
          </span>
          <button
            type="submit"
            className="comment-submit-button"
            disabled={isSubmitting || commentContent.trim().length === 0}
          >
            {isSubmitting ? 'Posting...' : 'Post Comment'}
          </button>
        </div>
      </form>

      {/* Error message */}
      {error && (
        <div className="comment-error">
          {error}
          {showRetry && (
            <button onClick={handleRetry} className="retry-button">
              Retry
            </button>
          )}
        </div>
      )}

      {/* Comments list */}
      <div className="comments-list">
        {isLoading && comments.length === 0 ? (
          <div className="comments-loading">Loading comments...</div>
        ) : comments.length === 0 ? (
          <div className="comments-empty">No comments yet. Be the first to comment!</div>
        ) : (
          <>
            {comments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                currentUserId={user.id}
                onDelete={handleDelete}
              />
            ))}
          </>
        )}
      </div>

      {/* Load more button */}
      {hasMore && (
        <div className="comment-load-more">
          <button
            onClick={handleLoadMore}
            className="load-more-button"
            disabled={isLoading}
          >
            {isLoading ? 'Loading...' : 'Load More Comments'}
          </button>
        </div>
      )}
    </div>
  );
};

export default CommentSection;
