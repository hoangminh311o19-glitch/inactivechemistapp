/** Khung nét đứt tỷ lệ 16:9 để căn bố cục khi quay video. Không chặn thao tác chuột. */
export default function FrameOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center">
      <div
        className="border-2 border-dashed border-sky-400/60"
        style={{ aspectRatio: '16 / 9', width: 'min(100%, calc((100vh) * 16 / 9))', maxHeight: '100%' }}
      />
    </div>
  )
}
