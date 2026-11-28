"use client";

import { Scenario } from "@/lib/simulation/scenarios";

interface ScenarioPickerProps {
  scenarios: Scenario[];
  activePresetId: string | null;
  onSelect: (scenario: Scenario) => void;
}

export default function ScenarioPicker({ scenarios, activePresetId, onSelect }: ScenarioPickerProps) {
  const active = scenarios.find((s) => s.id === activePresetId);

  return (
    <div>
      <h3 className="text-sm font-semibold text-text-primary">Scenario presets</h3>
      <div aria-label="Scenario presets" className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {scenarios.map((scenario) => {
          const isActive = scenario.id === activePresetId;
          return (
            <button
              key={scenario.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelect(scenario)}
              className={`rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                isActive
                  ? "border-accent bg-accent/10 text-text-primary"
                  : "border-border text-text-secondary hover:border-border-strong hover:text-text-primary"
              }`}
            >
              <div className="font-medium">{scenario.name}</div>
              <div className="mt-0.5 text-xs text-text-muted">{scenario.summary}</div>
            </button>
          );
        })}
        <div
          aria-hidden="true"
          className={`rounded-md border px-3 py-2 text-left text-sm ${
            activePresetId === null
              ? "border-accent bg-accent/10 text-text-primary"
              : "border-border text-text-muted"
          }`}
        >
          <div className="font-medium">Custom</div>
          <div className="mt-0.5 text-xs text-text-muted">
            Loaded automatically when you adjust a control below.
          </div>
        </div>
      </div>
      {activePresetId === null && (
        <p className="sr-only" role="status">
          Custom configuration loaded.
        </p>
      )}

      {active && (
        <p className="mt-3 rounded-md border border-border bg-surface-sunken px-3 py-2 text-xs text-text-secondary">
          <span className="font-medium text-text-primary">What to watch for: </span>
          {active.watchFor}
        </p>
      )}
    </div>
  );
}
