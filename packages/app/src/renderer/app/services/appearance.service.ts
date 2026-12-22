import { DOCUMENT, Service, computed, effect, inject } from '@angular/core';
import { SettingsDefault } from 'src/renderer/app/constants/settings-schema.constants';
import { updateSettingsAction } from 'src/renderer/app/stores/actions';
import { Store } from 'src/renderer/app/stores/store';
import { AppTheme } from 'src/shared/models/settings.model';

@Service()
export class AppearanceService {
  private document = inject(DOCUMENT);
  private store = inject(Store);
  private settings = this.store.selectSignal('settings');

  public readonly themes = [
    { id: 'dark', name: 'Dark' },
    { id: 'light', name: 'Light' }
  ] as const;

  public readonly theme = computed(
    () => this.settings()?.theme ?? SettingsDefault.theme
  );

  constructor() {
    effect(() => {
      this.document.documentElement.setAttribute(
        'data-app-theme',
        this.theme()
      );
    });
  }

  public select(theme: AppTheme) {
    this.store.update(updateSettingsAction({ theme }));
  }
}
