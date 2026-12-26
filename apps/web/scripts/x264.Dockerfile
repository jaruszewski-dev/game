# ffmpeg z libx264 dla `record-video.ts`: wiele dystrybucji ma ffmpeg bez tego kodera.
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf
RUN apk add --no-cache ffmpeg
ENTRYPOINT ["nice", "-n", "19", "ffmpeg"]
