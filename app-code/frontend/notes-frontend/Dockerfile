# frontend/Dockerfile
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Install the versions pinned in the lockfile
COPY package.json package-lock.json ./
RUN npm ci

# Copy the rest of the application files
COPY . /app/

# Build the React app
RUN DISABLE_ESLINT_PLUGIN=true npm run build

# Expose port 3000
EXPOSE 3000

# Serve the built files
CMD ["npx", "serve", "-s", "build", "-l", "3000"]
