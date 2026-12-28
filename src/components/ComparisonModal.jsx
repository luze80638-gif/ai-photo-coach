import { useState } from 'react'

export default function ComparisonModal({
  records,
  beforeShot,
  onResetBaseline,
  onDownloadCollage,
  onClose,
}) {
  const [selectedIndex, setSelectedIndex] = useState(0)

  const safeIndex = Math.min(selectedIndex, Math.max(0, records.length - 1))
  const currentRecord = records[safeIndex] || null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="拍前拍后对比相册"
      className="fixed inset-0 z-40 flex flex-col bg-zinc-950/95 text-white backdrop-blur-md"
    >
      {/* 顶部栏 */}
      <div
        className="flex items-center justify-between border-b border-white/10 px-4 pb-3"
        style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}
      >
        <div>
          <h2 className="text-base font-semibold text-white">拍前 / 拍后对比相册</h2>
          <p className="text-[11px] text-zinc-400">
            {records.length > 0
              ? `共 ${records.length} 组对比记录 · 长按图片可直接存至 iPhone 相册`
              : '听从 AI 导演建议后按下快门，即可自动生成左右对比图'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭对比相册"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-zinc-200 active:scale-90"
        >
          ✕
        </button>
      </div>

      {/* 主展示区 */}
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-4">
        {currentRecord ? (
          <div className="flex w-full max-w-md flex-col items-center">
            {/* 允许 iPhone Safari 长按弹出“存储到照片”系统菜单 */}
            <img
              src={currentRecord.collageUrl}
              alt="调整前与 AI 指导后左右对比图"
              className="max-h-[60dvh] w-full rounded-2xl border border-white/15 object-contain shadow-2xl select-auto"
              style={{
                WebkitTouchCallout: 'default',
                WebkitUserSelect: 'auto',
                userSelect: 'auto',
              }}
            />

            <p className="mt-3 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1 text-[11px] text-emerald-200">
              长按上方图片选择「存储到“照片”」即可保存至相册
            </p>

            {/* 多条历史缩略图切换 */}
            {records.length > 1 && (
              <div className="mt-4 flex w-full gap-2 overflow-x-auto pb-1">
                {records.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                      idx === safeIndex
                        ? 'border-emerald-400'
                        : 'border-white/15 opacity-65'
                    }`}
                  >
                    <img
                      src={item.collageUrl}
                      alt={`对比记录 ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex max-w-xs flex-col items-center text-center">
            {beforeShot?.imageUrl ? (
              <div className="mb-4 overflow-hidden rounded-2xl border border-white/15 bg-black/40 p-2">
                <img
                  src={beforeShot.imageUrl}
                  alt="已记录的调整前初始画面"
                  className="max-h-56 rounded-xl object-contain"
                />
                <p className="mt-2 text-[11px] text-zinc-300">
                  已自动锁定「调整前」初始帧
                  {beforeShot.score != null ? `（初始评分 ${beforeShot.score} 分）` : ''}
                </p>
              </div>
            ) : (
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-2xl">
                🖼️
              </div>
            )}
            <p className="text-sm font-medium text-white">尚未生成对比图</p>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              返回取景器按 AI 导演建议调整机位或姿势后，按下底部白色快门，系统会自动拼接“调整前 / AI 指导后”对比图。
            </p>
          </div>
        )}
      </div>

      {/* 底部操作栏 */}
      <div
        className="flex items-center justify-center gap-3 border-t border-white/10 px-4 pt-3"
        style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
      >
        <button
          type="button"
          onClick={onResetBaseline}
          className="flex-1 rounded-full border border-white/15 bg-white/10 py-2.5 text-xs font-medium text-zinc-100 active:scale-95"
        >
          重设「调整前」基准
        </button>

        {currentRecord && (
          <button
            type="button"
            onClick={() => onDownloadCollage(currentRecord)}
            className="flex-1 rounded-full bg-white py-2.5 text-xs font-semibold text-zinc-950 active:scale-95"
          >
            下载对比图
          </button>
        )}
      </div>
    </div>
  )
}
