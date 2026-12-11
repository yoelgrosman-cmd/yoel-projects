# שלב 1: בניית מנוע הזיהוי Audiveris מהמקור
FROM eclipse-temurin:21-jdk AS omr
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 https://github.com/Audiveris/audiveris /src
WORKDIR /src
RUN ./gradlew --no-daemon :app:installDist -x test \
 && mkdir -p /out && cp -r "$(dirname "$(dirname "$(find app/build/install -path '*/bin/Audiveris' | head -1)")")" /out/audiveris \
 && ls /out/audiveris/bin

# שלב 2: האפליקציה + Node + Java + Tesseract
FROM node:22-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    openjdk-21-jre-headless tesseract-ocr tesseract-ocr-eng tesseract-ocr-heb \
    libfreetype6 fontconfig && rm -rf /var/lib/apt/lists/*
COPY --from=omr /out/audiveris /opt/audiveris
RUN ln -s /opt/audiveris/bin/Audiveris /usr/local/bin/audiveris
ENV TESSDATA_PREFIX=/usr/share/tesseract-ocr/5/tessdata
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY public ./public
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
VOLUME /data
EXPOSE 3000
CMD ["node", "server/index.js"]
