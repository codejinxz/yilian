import { useTheme as useSettingsTheme } from '@shell/theme/hooks';
import { transformColorWithOpacity } from '@skyroc/color';

/**
 * 取热力格颜色：0 次为中性底，1-3 次按主色逐档加深，4 次及以上为主色。
 * @param value 当日活跃次数
 * @param themeColor 当前主题主色
 * @param darkMode 是否暗色模式
 * @returns CSS 颜色值
 */
function heatColor(value: number, themeColor: string, darkMode: boolean): string {
  if (value <= 0) {
    return darkMode ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)';
  }
  if (value >= 4) {
    return themeColor;
  }
  const opacity = [0, 0.18, 0.36, 0.56][value];
  return transformColorWithOpacity(themeColor, opacity, darkMode ? '#000000' : '#ffffff');
}

/**
 * 近 30 天热力格：15 列方格展示每日活跃次数。
 * @param props.values 每日活跃次数序列
 */
export default function HeatGrid({ values }: { values: number[] }) {
  const { darkMode, themeColor } = useSettingsTheme();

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
            backgroundColor: heatColor(value, themeColor, darkMode),
            borderRadius: 1,
            display: 'block'
          }}
          title={`${value} 次`}
        />
      ))}
    </div>
  );
}
