import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { NgbTooltip } from '@ng-bootstrap/ng-bootstrap';
import { combineLatest } from 'rxjs';
import { map } from 'rxjs/operators';
import { SvgComponent } from 'src/renderer/app/components/svg/svg.component';
import { MainApiService } from 'src/renderer/app/services/main-api.service';
import { SettingsService } from 'src/renderer/app/services/settings.service';
import { UIService } from 'src/renderer/app/services/ui.service';
import { Store } from 'src/renderer/app/stores/store';

@Component({
  selector: 'app-self-hosting-instructions-modal',
  templateUrl: './self-hosting-instructions-modal.component.html',
  imports: [SvgComponent, AsyncPipe, NgbTooltip]
})
export class SelfHostingInstructionsModalComponent {
  private uiService = inject(UIService);
  private mainApiService = inject(MainApiService);
  private store = inject(Store);
  private settingsService = inject(SettingsService);

  public automationDocsUrl =
    'https://mockoon.com/pro/docs/latest/features/automation-api/#using-the-api-in-cicd';
  public isOwner$ = this.store
    .select('user')
    .pipe(map((user) => user?.teamRole === 'owner'));
  public apiUrl$ = this.settingsService
    .selectApiUrlChanges()
    .pipe(map((url) => new URL(url).origin));
  public environmentUuid$ = this.uiService.getModalPayload$(
    'selfHostingInstructions'
  );
  public environment$ = this.environmentUuid$.pipe(
    map((uuid) => this.store.getEnvironmentByUUID(uuid))
  );
  public cliCommand$ = combineLatest([
    this.environmentUuid$,
    this.apiUrl$
  ]).pipe(
    map(([uuid, apiUrl]) => {
      const { protocol, hostname } = new URL(apiUrl);
      if (!uuid || (protocol === 'http:' && hostname.endsWith('.localhost'))) {
        return null;
      }

      return `mockoon-cli start --data ${apiUrl}/api/v1/environments/${uuid}`;
    })
  );

  public close() {
    this.uiService.closeModal('selfHostingInstructions');
  }

  public copy(text: string) {
    this.mainApiService.send('APP_WRITE_CLIPBOARD', text);
  }
}
