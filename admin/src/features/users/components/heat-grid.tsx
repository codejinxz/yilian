const HEAT_COLORS = [
  '#e8e2d5',
  'rgba(178,58,46,0.18)',
  'rgba(178,58,46,0.36)',
  'rgba(178,58,46,0.56)',
  '#b23a2e'
] as const;

/**
 * 取热力格颜色：0 次为纸灰，1-3 次逐档加深，4 次及以上为朱红。
 * @param value 当日活跃次数
 * @returns CSS 颜色值
 */
function heatColor(value: number): string {
  if (value <= 0) {
    return HEAT_COLORS[0];
  }
  if (value >= 4) {
    return HEAT_COLORS[4];
  }
  return HEAT_COLORS[value];
}

/**
 * 近 30 天热力格：15 列方格展示每日活跃次数。
 * @param props.values 每日活跃次数序列
 */
export default function HeatGrid({ values }: { values: number[] }) {
  return (
    <div
      aria-label="近 30 天练习热力"
      className="grid grid-cols-[repeat(15,1fr)] gap-4px"
      role="img"
    >
      {values.map((value, index) => (
        <i
          // 热力格按固定日期位置渲染，位置即稳定标识
          key={index}
          style={{
            aspectRatio: '1 / 1',
            backgroundColor: heatColor(value),
            borderRadius: 1,
            display: 'block'
          }}
          title={`${value} 次`}
        />
      ))}
    </div>
  );
}
