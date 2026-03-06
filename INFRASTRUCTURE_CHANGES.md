# Cambios Manuales Requeridos en infrastructure/lib/app-stack.ts

El archivo `infrastructure/lib/app-stack.ts` tiene problemas de codificación. Por favor, realiza estos cambios manualmente:

## Paso 1: Restaurar el archivo limpio

```bash
git checkout HEAD -- infrastructure/lib/app-stack.ts
```

## Paso 2: Agregar las 3 funciones Lambda de comentarios

Busca la función `likePostFunction` (alrededor de la línea 287-297) y agrega DESPUÉS de ella:

```typescript
    // Lambda function for creating comments
    const createCommentFunction = new lambda.Function(this, 'CreateCommentFunction', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'createComment.handler',
      code: lambda.Code.fromAsset(getLambdaPackagePath('createComment')),
      environment: {
        COMMENTS_TABLE: this.commentsTable.tableName,
        POSTS_TABLE: this.postsTable.tableName,
        USERS_TABLE: this.usersTable.tableName
      }
    });

    // Lambda function for getting comments
    const getCommentsFunction = new lambda.Function(this, 'GetCommentsFunction', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'getComments.handler',
      code: lambda.Code.fromAsset(getLambdaPackagePath('getComments')),
      environment: {
        COMMENTS_TABLE: this.commentsTable.tableName,
        USERS_TABLE: this.usersTable.tableName
      }
    });

    // Lambda function for deleting comments
    const deleteCommentFunction = new lambda.Function(this, 'DeleteCommentFunction', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'deleteComment.handler',
      code: lambda.Code.fromAsset(getLambdaPackagePath('deleteComment')),
      environment: {
        COMMENTS_TABLE: this.commentsTable.tableName,
        POSTS_TABLE: this.postsTable.tableName
      }
    });
```

## Paso 3: Agregar permisos de DynamoDB

Busca la línea `this.likesTable.grantReadWriteData(likePostFunction);` (alrededor de la línea 320) y agrega DESPUÉS de ella:

```typescript
    // Comment function permissions
    this.commentsTable.grantReadWriteData(createCommentFunction);
    this.postsTable.grantReadWriteData(createCommentFunction);
    this.usersTable.grantReadData(createCommentFunction);
    this.commentsTable.grantReadData(getCommentsFunction);
    this.usersTable.grantReadData(getCommentsFunction);
    this.commentsTable.grantReadWriteData(deleteCommentFunction);
    this.postsTable.grantReadWriteData(deleteCommentFunction);
```

## Paso 4: Agregar rutas de API Gateway

Busca las líneas con `likePost.addMethod` (alrededor de la línea 343-345) y agrega DESPUÉS de ellas:

```typescript
    // Comment endpoints
    const comments = postId.addResource('comments');
    comments.addMethod('POST', new apigateway.LambdaIntegration(createCommentFunction));
    comments.addMethod('GET', new apigateway.LambdaIntegration(getCommentsFunction));
    
    const commentId = comments.addResource('{commentId}');
    commentId.addMethod('DELETE', new apigateway.LambdaIntegration(deleteCommentFunction));
```

## Paso 5: Verificar y Desplegar

```bash
# Construir el backend
yarn build:backend

# Desplegar la infraestructura
yarn deploy:infra
```

## Resumen de Cambios

- **3 funciones Lambda**: createCommentFunction, getCommentsFunction, deleteCommentFunction
- **7 permisos de DynamoDB**: Para leer/escribir en CommentsTable, PostsTable y UsersTable
- **3 rutas de API**: POST /posts/{postId}/comments, GET /posts/{postId}/comments, DELETE /posts/{postId}/comments/{commentId}

Todos los cambios están listos en el backend y frontend. Solo falta la configuración de infraestructura.
