# Pasos Finales para Completar la Implementación de Comentarios

## Estado Actual

✅ **Backend**: Las 3 funciones Lambda están implementadas y testeadas (72 tests pasando)
- `backend/src/functions/posts/createComment.js`
- `backend/src/functions/posts/getComments.js`  
- `backend/src/functions/posts/deleteComment.js`

✅ **Frontend**: Los componentes React están implementados e integrados
- `frontend/src/components/CommentItem.tsx`
- `frontend/src/components/CommentSection.tsx`
- Integrados en Feed.tsx y Profile.tsx

❌ **Infraestructura**: Falta configurar en `infrastructure/lib/app-stack.ts`

## Lo Que Necesitas Hacer

### Opción 1: Editar Manualmente (RECOMENDADO)

Abre `infrastructure/lib/app-stack.ts` en tu editor y realiza estos 3 cambios:

#### 1. Agregar las 3 funciones Lambda (después de la línea 297)

Busca donde termina `likePostFunction` (línea ~297) y agrega:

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

#### 2. Agregar permisos de DynamoDB (después de la línea 320)

Busca `this.likesTable.grantReadWriteData(likePostFunction);` (línea ~320) y agrega DESPUÉS:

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

#### 3. Agregar rutas de API Gateway (después de la línea 345)

Busca estas líneas (alrededor de la línea 343-345):
```typescript
    const postId = posts.addResource('{postId}');
    const likePost = postId.addResource('like');
    likePost.addMethod('POST', new apigateway.LambdaIntegration(likePostFunction));
```

Y agrega DESPUÉS:

```typescript
    // Comment endpoints
    const comments = postId.addResource('comments');
    comments.addMethod('POST', new apigateway.LambdaIntegration(createCommentFunction));
    comments.addMethod('GET', new apigateway.LambdaIntegration(getCommentsFunction));
    
    const commentId = comments.addResource('{commentId}');
    commentId.addMethod('DELETE', new apigateway.LambdaIntegration(deleteCommentFunction));
```

### Opción 2: Usar el Archivo de Respaldo

Si tienes problemas editando manualmente, hay un archivo `infrastructure/lib/app-stack-clean.ts` que puedes usar como referencia.

## Después de Hacer los Cambios

### 1. Instalar Yarn (si no lo tienes)

```powershell
npm install -g yarn
```

### 2. Construir el Backend

```powershell
yarn build:backend
```

Esto creará los archivos .zip de las funciones Lambda en `backend/dist/lambda-packages/`

### 3. Desplegar la Infraestructura

```powershell
yarn deploy:infra
```

Esto desplegará:
- Las 3 nuevas funciones Lambda
- Los permisos de DynamoDB
- Las 3 nuevas rutas de API Gateway

## Verificación

Después del despliegue, deberías ver en la consola de AWS:

1. **Lambda**: 3 nuevas funciones
   - CreateCommentFunction
   - GetCommentsFunction
   - DeleteCommentFunction

2. **API Gateway**: 3 nuevas rutas
   - POST /posts/{postId}/comments
   - GET /posts/{postId}/comments
   - DELETE /posts/{postId}/comments/{commentId}

## Solución de Problemas

### Si yarn no funciona:
```powershell
# Instalar yarn globalmente
npm install -g yarn

# O usar npx
npx yarn build:backend
npx yarn deploy:infra
```

### Si hay errores de TypeScript:
```powershell
# Limpiar y reconstruir
yarn workspace infrastructure build
```

### Si el despliegue falla:
- Verifica que tienes credenciales de AWS configuradas
- Verifica que el archivo app-stack.ts no tiene errores de sintaxis
- Revisa los logs de CloudFormation en la consola de AWS

## Resumen

**3 cambios en 1 archivo** (`infrastructure/lib/app-stack.ts`):
1. ✏️ Agregar 3 funciones Lambda (52 líneas)
2. ✏️ Agregar 7 permisos de DynamoDB (7 líneas)
3. ✏️ Agregar 5 rutas de API Gateway (5 líneas)

**Total: ~64 líneas de código**

Una vez hecho esto, ejecuta:
```powershell
yarn build:backend
yarn deploy:infra
```

¡Y listo! La funcionalidad de comentarios estará completamente desplegada.
