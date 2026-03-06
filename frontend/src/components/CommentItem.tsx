import React, { useState, useMemo } from 'react';
import { CommentWithUser } from '../types/comment';
import { Link } from 'react-router-dom';
import DOMPurify from 'dompurify';

interface CommentItemProps {
  comment: CommentWithUser;
  currentUserId: string;
  onDelete: (commentId: string) => Promise<void>;
}

const CommentItem: React.FC<CommentItemProps> = ({ comment, currentUserId, onDelete }) => {
  const [isDeleting, setIsDeleting] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return date.toLocaleString();
    } catch (error) {
      return 'Unknown date';
    }
  };

  const handleDeleteClick = () => {
    setShowConfirm(true);
    setDeleteError(null);
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    setDeleteError(null);
    
    try {
      await onDelete(comment.id);
      // Success - component will be removed from parent
    } catch (error) {
      console.error('Error deleting comment:', error);
      
      // Show inline error message (Requirement 9.4)
      const errorMessage = error instanceof Error ? error.message : 'Failed to delete comment';
      
      if (errorMessage.includes('403')) {
        setDeleteError('You do not have permission to delete this comment.');
      } else if (errorMessage.includes('404')) {
        setDeleteError('This comment no longer exists.');
      } else if (errorMessage.includes('network') || errorMessage.includes('Failed to fetch')) {
        setDeleteError('Network error. Please check your connection and try again.');
      } else {
        setDeleteError('Unable to delete comment. Please try again.');
      }
      
      setIsDeleting(false);
      setShowConfirm(false);
    }
  };

  const handleCancelDelete = () => {
    setShowConfirm(false);
    setDeleteError(null);
  };

  const isOwner = comment.userId === currentUserId;
  
  // Handle missing user data gracefully (Requirement 9.5)
  // If user profile data cannot be fetched, display "Unknown User" as fallback
  const displayName = comment.user?.displayName || 'Unknown User';
  const userIdForLink = comment.user?.id || comment.userId;

  // Sanitize comment content to prevent XSS attacks (Requirement 11.1)
  const sanitizedContent = useMemo(() => {
    return DOMPurify.sanitize(comment.content, {
      ALLOWED_TAGS: [], // Strip all HTML tags
      ALLOWED_ATTR: [], // Strip all attributes
      KEEP_CONTENT: true, // Keep text content
    });
  }, [comment.content]);

  return (
    <div className="comment-item">
      <div className="comment-header">
        <Link to={`/profile/${userIdForLink}`} className="user-link">
          {displayName}
          {!comment.user && <span className="user-data-missing" title="User information unavailable"> (?)</span>}
        </Link>
        <span className="comment-date">{formatDate(comment.createdAt)}</span>
      </div>
      <div className="comment-content">{sanitizedContent}</div>
      {deleteError && (
        <div className="comment-item-error">{deleteError}</div>
      )}
      {isOwner && (
        <div className="comment-actions">
          {!showConfirm ? (
            <button
              onClick={handleDeleteClick}
              className="delete-button"
              disabled={isDeleting}
            >
              Delete
            </button>
          ) : (
            <div className="delete-confirm">
              <span className="confirm-text">Delete this comment?</span>
              <button
                onClick={handleConfirmDelete}
                className="confirm-button"
                disabled={isDeleting}
              >
                {isDeleting ? 'Deleting...' : 'Yes'}
              </button>
              <button
                onClick={handleCancelDelete}
                className="cancel-button"
                disabled={isDeleting}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CommentItem;
