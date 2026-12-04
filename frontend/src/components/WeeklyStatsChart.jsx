import React from 'react';

export const WeeklyStatsChart = ({
  data,
  title = 'Weekly Activity Comparison',
}) => {
  const maxVal = Math.max(
    4,
    ...data.map((d) => Math.max(d.thisWeek, d.lastWeek))
  );

  const ticks = [0, Math.ceil(maxVal * 0.33), Math.ceil(maxVal * 0.66), maxVal];

  return (
    <div className="bg-white rounded-xl border border-[#E8E8E8] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h3 className="text-sm font-bold text-[#191919]">{title}</h3>
        <div className="flex items-center gap-5 text-xs font-medium text-[#525256]">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-2 rounded-xs bg-[#299D91] inline-block" />
            <span>This week</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-2 rounded-xs bg-[#E8E8E8] inline-block" />
            <span>Last week</span>
          </span>
        </div>
      </div>

      <div className="flex gap-3 items-end">
        <div className="flex flex-col-reverse justify-between h-44 text-[11px] text-[#878787] tabular-nums pr-2 pb-6">
          {ticks.map((t, i) => (
            <span key={i}>{t}</span>
          ))}
        </div>

        <div className="flex-1 grid grid-cols-7 gap-2 sm:gap-4 items-end border-b border-[#E8E8E8] pb-2">
          {data.map((point) => {
            const thisH = Math.max(6, Math.round((point.thisWeek / maxVal) * 140));
            const lastH = Math.max(6, Math.round((point.lastWeek / maxVal) * 140));

            return (
              <div key={point.label} className="flex flex-col items-center gap-2 group">
                <div className="h-36 flex items-end justify-center gap-1.5 w-full">
                  <div
                    title={`Last week: ${point.lastWeek}`}
                    style={{ height: `${lastH}px` }}
                    className="w-2.5 sm:w-3.5 bg-[#E8E8E8] rounded-t-sm transition-all duration-300 group-hover:bg-[#D4D4D8]"
                  />
                  <div
                    title={`This week: ${point.thisWeek}`}
                    style={{ height: `${thisH}px` }}
                    className="w-2.5 sm:w-3.5 bg-[#299D91] rounded-t-sm transition-all duration-300 group-hover:bg-[#22857B]"
                  />
                </div>
                <span className="text-[11px] font-medium text-[#878787] whitespace-nowrap tabular-nums">
                  {point.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
