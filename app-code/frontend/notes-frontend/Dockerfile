FROM node:18-alpine

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci

RUN npm install -g serve@14.2.4

COPY . /app/

ARG REACT_APP_API
RUN DISABLE_ESLINT_PLUGIN=true npm run build

ENV HOME=/tmp
ENV NPM_CONFIG_CACHE=/tmp/.npm

USER 1001

EXPOSE 3000

CMD ["serve", "-s", "build", "-l", "3000"]
