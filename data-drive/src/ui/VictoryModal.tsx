import { formatTime, type RaceResults } from '../game/Game';
import { Button } from './shared';

interface VictoryModalProps {
  results: RaceResults;
  onReplay: () => void;
  onNextTrack: () => void;
  onGarage: () => void;
  onMenu: () => void;
}

export function VictoryModal({ results, onReplay, onNextTrack, onGarage, onMenu }: VictoryModalProps) {
  return (
    <div className="bg-ink/72 fixed inset-0 z-40 flex items-center justify-center overflow-y-auto p-4 backdrop-blur-sm">
      <div
        className="panel my-auto flex w-full max-w-lg flex-col gap-5 rounded-2xl border border-white/15 p-6 text-center shadow-2xl"
        role="dialog"
        aria-label="Race Finished"
      >
        <div>
          <div className="mb-1 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-semibold tracking-[0.22em] uppercase">
            <span>
              {results.place === 1 ? '🥇 1st Place' : results.place === 2 ? '🥈 2nd Place' : results.place === 3 ? '🥉 3rd Place' : `🏁 ${results.place}th / ${results.totalRacers}`}
              {results.isNewBest ? ' · New Record' : ''}
            </span>
          </div>
          <h2 className="display mt-2 text-5xl leading-none">
            {results.isNewBest ? (
              <>
                NEW <span className="text-[#7dffa0]">BEST</span>
              </>
            ) : (
              <>
                RACE <span className="text-ember">COMPLETE</span>
              </>
            )}
          </h2>
          <p className="mt-1 text-xs font-medium tracking-[0.2em] text-white/55 uppercase">{results.trackName}</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/25 py-4">
          <div className="text-[10px] tracking-[0.28em] text-white/45 uppercase">Finish Time</div>
          <div className="display mt-0.5 text-6xl text-white">{formatTime(results.time)}</div>
          {results.bestTime !== null && (
            <div className={`mt-1 text-xs font-semibold ${results.isNewBest ? 'text-[#7dffa0]' : 'text-peach'}`}>
              {results.isNewBest
                ? 'Fastest lap on this track!'
                : `Best: ${formatTime(results.bestTime)} (+${(results.time - results.bestTime).toFixed(2)} s)`}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="text-[10px] tracking-[0.2em] text-white/45 uppercase">Top Speed</div>
            <div className="display mt-0.5 text-2xl text-white">
              {results.topSpeedKmh} <span className="text-xs text-white/50">km/h</span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="text-[10px] tracking-[0.2em] text-white/45 uppercase">Best Drift</div>
            <div className="display mt-0.5 text-2xl text-[#38bdf8]">{results.bestDriftDeg}°</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="text-[10px] tracking-[0.2em] text-white/45 uppercase">Handling</div>
            <div className="display mt-0.5 text-xl text-white capitalize">{results.preset}</div>
          </div>
        </div>

        {results.splits.length > 0 && (
          <div>
            <div className="mb-1.5 text-[10px] tracking-[0.25em] text-white/45 uppercase">Sector Splits</div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {results.splits.map((s, i) => (
                <div
                  key={i}
                  className="rounded border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-white/80"
                >
                  <span className="mr-1 text-white/40">S{i + 1}</span>
                  {formatTime(s)}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          <Button primary onClick={onReplay}>
            Race Again ↻
          </Button>
          <Button onClick={onNextTrack}>Next Track ▸</Button>
          <Button onClick={onGarage}>Garage</Button>
          <Button onClick={onMenu}>Title</Button>
        </div>
      </div>
    </div>
  );
}
