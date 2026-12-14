# Use Node.js 22 slim as base
FROM node:22-slim

# Install system dependencies for PDF processing and native module building
RUN apt-get update && apt-get install -y \
    libreoffice \
    poppler-utils \
    ghostscript \
    fonts-liberation \
    fonts-dejavu \
    fonts-opensymbol \
    libfontconfig1 \
    python3 \
    python3-pip \
    make \
    g++ \
    build-essential \
    default-jre \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Create app directory
WORKDIR /usr/src/app

# Copy package files
COPY package*.json ./

# Install app dependencies
RUN npm ci --omit=dev --legacy-peer-deps

# Install Python dependencies for PDF conversion
# --break-system-packages is required for newer Debian/Ubuntu in Docker without venv
COPY requirements.txt ./
RUN pip3 install -r requirements.txt --break-system-packages

# Copy app source
COPY . .

# Create uploads directory
RUN mkdir -p uploads && chmod 777 uploads

# Set environment variables
ENV NODE_ENV=production
ENV PORT=5000
ENV LIBREOFFICE_PATH=/usr/bin/soffice

# Expose port
EXPOSE 5000

# Start the application
CMD [ "node", "server.js" ]
