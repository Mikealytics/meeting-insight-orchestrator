FROM node:20-slim

WORKDIR /app/ui

COPY package.json package-lock.json /app/ui/
RUN npm ci

COPY . /app/ui

EXPOSE 3001

CMD ["npm", "run", "dev", "--", "-p", "3001", "-H", "0.0.0.0"]
