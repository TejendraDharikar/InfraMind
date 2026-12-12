FROM node:22-alpine

WORKDIR /app

# Disable husky for Docker builds
ENV HUSKY=0

# Install dependencies for workspace
COPY package.json yarn.lock nx.json ./
COPY apps/inframind-backend/package.json apps/inframind-backend/
COPY apps/inframind-frontend/package.json apps/inframind-frontend/
COPY libs/contract/package.json libs/contract/

RUN yarn install --frozen-lockfile

# Copy the rest of the code
COPY . .

# Build frontend
# Build the shared contract, then the frontend
RUN yarn nx run inframind-frontend:build

EXPOSE 3000
CMD ["yarn", "workspace", "inframind-frontend", "start"]
