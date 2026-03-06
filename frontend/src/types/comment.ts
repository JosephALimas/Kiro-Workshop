export interface Comment {
  id: string;
  postId: string;
  userId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface CommentWithUser extends Comment {
  user?: {
    id: string;
    username: string;
    displayName: string;
  };
}
