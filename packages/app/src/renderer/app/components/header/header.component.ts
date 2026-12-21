import { AsyncPipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { User } from '@mockoon/cloud';
import { Environment } from '@mockoon/commons';
import {
  NgbDropdown,
  NgbDropdownItem,
  NgbDropdownMenu,
  NgbDropdownToggle,
  NgbTooltip
} from '@ng-bootstrap/ng-bootstrap';
import { EMPTY, Observable, forkJoin, from } from 'rxjs';
import { catchError, defaultIfEmpty, map, switchMap } from 'rxjs/operators';
import { SvgComponent } from 'src/renderer/app/components/svg/svg.component';
import { TeamPresenceComponent } from 'src/renderer/app/components/team-presence/team-presence.component';
import { planLabels } from 'src/renderer/app/constants/user.constant';
import { EnvironmentLog } from 'src/renderer/app/models/environment-logs.model';
import {
  EnvironmentStatus,
  ViewsNameType
} from 'src/renderer/app/models/store.model';
import { AppearanceService } from 'src/renderer/app/services/appearance.service';
import { DeployService } from 'src/renderer/app/services/deploy.service';
import { EnvironmentsService } from 'src/renderer/app/services/environments.service';
import { MainApiService } from 'src/renderer/app/services/main-api.service';
import { RemoteConfigService } from 'src/renderer/app/services/remote-config.service';
import { SyncService } from 'src/renderer/app/services/sync.service';
import { ToastsService } from 'src/renderer/app/services/toasts.service';
import { UIService } from 'src/renderer/app/services/ui.service';
import { UserService } from 'src/renderer/app/services/user.service';
import { WorkspaceService } from 'src/renderer/app/services/workspace.service';
import { Store } from 'src/renderer/app/stores/store';
import { Config } from 'src/renderer/config';
import { environment as env } from 'src/renderer/environments/environment';
import { PlanIndicatorComponent } from '../plan-indicator/plan-indicator.component';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss'],
  imports: [
    NgbTooltip,
    SvgComponent,
    TeamPresenceComponent,
    NgbDropdown,
    NgbDropdownItem,
    NgbDropdownToggle,
    NgbDropdownMenu,
    AsyncPipe,
    PlanIndicatorComponent
  ]
})
export class HeaderComponent implements OnInit {
  private store = inject(Store);
  private environmentsService = inject(EnvironmentsService);
  private userService = inject(UserService);
  private remoteConfigService = inject(RemoteConfigService);
  private uiService = inject(UIService);
  private syncService = inject(SyncService);
  private toastsService = inject(ToastsService);
  private deployService = inject(DeployService);
  private workspaceService = inject(WorkspaceService);
  private mainApiService = inject(MainApiService);

  public appearance = inject(AppearanceService);
  public activeEnvironment$: Observable<Environment>;
  public user$: Observable<User>;
  public activeView$: Observable<ViewsNameType>;
  public activeEnvironmentState$: Observable<EnvironmentStatus>;
  public environmentLogs$: Observable<EnvironmentLog[]>;
  public os$: Observable<string>;
  public sync$ = this.store.select('sync');
  public tabs: {
    id: ViewsNameType;
    title: string;
    icon: string;
    count$?: Observable<number>;
  }[];
  public planLabels = planLabels;
  public isDev = !env.production;
  public isWeb = Config.isWeb;
  public accountUrl$: Observable<string>;

  ngOnInit() {
    this.os$ = from(this.mainApiService.invoke('APP_GET_OS'));
    this.user$ = this.store.select('user');
    this.activeView$ = this.store.select('activeView');
    this.activeEnvironment$ = this.store.selectActiveEnvironment();
    this.activeEnvironmentState$ = this.store.selectActiveEnvironmentStatus();
    this.environmentLogs$ = this.store.selectActiveEnvironmentLogs();
    this.accountUrl$ = this.store
      .select('settings')
      .pipe(
        map((settings) =>
          settings?.apiUrl ? `${settings.apiUrl}/profile` : Config.accountUrl
        )
      );

    this.tabs = [
      {
        id: 'ENV_ROUTES',
        title: 'Routes',
        icon: 'endpoints',
        count$: this.activeEnvironment$.pipe(
          map((environment) => (environment ? environment.routes.length : null))
        )
      },
      {
        id: 'ENV_DATABUCKETS',
        title: 'Data',
        icon: 'data',
        count$: this.activeEnvironment$.pipe(
          map((environment) => (environment ? environment.data.length : null))
        )
      },
      {
        id: 'ENV_HEADERS',
        title: 'Headers',
        icon: 'featured_play_list',
        count$: this.activeEnvironment$.pipe(
          map((environment) =>
            environment ? environment.headers.length : null
          )
        )
      },
      {
        id: 'ENV_CALLBACKS',
        title: 'Callbacks',
        icon: 'call_made',
        count$: this.activeEnvironment$.pipe(
          map((environment) =>
            environment ? environment.callbacks.length : null
          )
        )
      },
      {
        id: 'ENV_LOGS',
        title: 'Logs',
        icon: 'history',
        count$: this.environmentLogs$.pipe(
          map((environmentLogs) =>
            environmentLogs ? environmentLogs.length : null
          )
        )
      },
      {
        id: 'ENV_PROXY',
        title: 'Proxy',
        icon: 'security'
      },
      { id: 'ENV_SETTINGS', title: 'Settings', icon: 'settings' }
    ];
  }

  /**
   * Set the application active view (routes / logs / settings)
   */
  public setActiveView(viewName: ViewsNameType) {
    this.environmentsService.setActiveView(viewName);
  }

  /**
   * Toggle active environment running state (start/stop)
   */
  public toggleEnvironment(
    environmentUuid: string,
    environmentStatus: EnvironmentStatus
  ) {
    if (this.isWeb) {
      // quick re-deploy
      if (environmentStatus.needRestart) {
        this.deployService.quickRedeploy(environmentUuid).subscribe();
      } else {
        this.uiService.openModal('deploy', environmentUuid);
      }
    } else {
      this.environmentsService.toggleEnvironment();
    }
  }

  public openSettings() {
    this.uiService.openModal('settings');
  }

  public login() {
    this.userService.startLoginFlow();
  }

  /**
   * Logout the user
   */
  public logout() {
    this.userService.logout().subscribe();
  }

  /**
   * Refresh the user account information
   */
  public refreshAccount() {
    forkJoin([
      this.userService.getUserInfo(true),
      this.remoteConfigService.fetchConfig(),
      this.workspaceService.getWorkspaces(true).pipe(defaultIfEmpty(null))
    ])
      .pipe(
        switchMap(() => this.deployService.getInstances(true)),
        catchError(() => EMPTY)
      )
      .subscribe(() => {
        this.toastsService.addToast('success', 'Account information refreshed');
      });
  }

  public disconnectSync() {
    this.syncService.disconnect();
  }

  public refreshAuthToken() {
    this.userService.getToken(true).subscribe();
  }

  /**
   * Open the command palette
   */
  public openCommandPalette() {
    this.uiService.openModal('commandPalette');
  }
}
