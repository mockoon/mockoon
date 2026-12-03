import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormsModule,
  ReactiveFormsModule,
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup
} from '@angular/forms';
import {
  DeployInstance,
  SyncDisconnectReasons,
  SyncErrors
} from '@mockoon/cloud';
import {
  Environment,
  Environments,
  ReorderAction,
  ReorderableContainers
} from '@mockoon/commons';
import {
  NgbCollapse,
  NgbDropdown,
  NgbDropdownItem,
  NgbDropdownMenu,
  NgbDropdownToggle,
  NgbTooltip
} from '@ng-bootstrap/ng-bootstrap';
import { BehaviorSubject, Observable, combineLatest, merge, of } from 'rxjs';
import {
  auditTime,
  delay,
  distinctUntilChanged,
  distinctUntilKeyChanged,
  filter,
  map,
  startWith,
  switchMap,
  tap
} from 'rxjs/operators';
import { TimedBoolean } from 'src/renderer/app/classes/timed-boolean';
import {
  DropdownMenuComponent,
  DropdownMenuElement,
  DropdownMenuItem,
  DropdownMenuSeparator
} from 'src/renderer/app/components/dropdown-menu/dropdown-menu.component';
import { EditableElementComponent } from 'src/renderer/app/components/editable-element/editable-element.component';
import { SvgComponent } from 'src/renderer/app/components/svg/svg.component';
import { TeamPresenceComponent } from 'src/renderer/app/components/team-presence/team-presence.component';
import { DraggableDirective } from 'src/renderer/app/directives/draggable.directive';
import { DropzoneDirective } from 'src/renderer/app/directives/dropzone.directive';
import { ResizeColumnDirective } from 'src/renderer/app/directives/resize-column.directive';
import { ScrollWhenActiveDirective } from 'src/renderer/app/directives/scroll-to-active.directive';
import { buildApiUrl } from 'src/renderer/app/libs/utils.lib';
import { EnvironmentsStatuses } from 'src/renderer/app/models/store.model';
import { EnvironmentsService } from 'src/renderer/app/services/environments.service';
import { EventsService } from 'src/renderer/app/services/events.service';
import { SettingsService } from 'src/renderer/app/services/settings.service';
import { SyncService } from 'src/renderer/app/services/sync.service';
import { UIService } from 'src/renderer/app/services/ui.service';
import { UserService } from 'src/renderer/app/services/user.service';
import { Store } from 'src/renderer/app/stores/store';
import { Config } from 'src/renderer/config';
import {
  EnvironmentsCategories,
  RecentLocalEnvironment,
  Settings
} from 'src/shared/models/settings.model';

type dropdownMenuPayload = { environmentUuid: string; syncStatus: boolean };

@Component({
  selector: 'app-environments-menu',
  templateUrl: './environments-menu.component.html',
  styleUrls: ['./environments-menu.component.scss'],
  imports: [
    DraggableDirective,
    DropzoneDirective,
    SvgComponent,
    NgbTooltip,
    DropdownMenuComponent,
    NgbCollapse,
    NgTemplateOutlet,
    ResizeColumnDirective,
    ScrollWhenActiveDirective,
    FormsModule,
    ReactiveFormsModule,
    EditableElementComponent,
    TeamPresenceComponent,
    AsyncPipe,
    NgbDropdown,
    NgbDropdownToggle,
    NgbDropdownMenu,
    NgbDropdownItem
  ]
})
export class EnvironmentsMenuComponent {
  private formBuilder = inject(UntypedFormBuilder);
  private environmentsService = inject(EnvironmentsService);
  private store = inject(Store);
  private eventsService = inject(EventsService);
  private settingsService = inject(SettingsService);
  private syncService = inject(SyncService);
  private uiService = inject(UIService);
  private userService = inject(UserService);

  public activeEnvironment$: Observable<Environment>;
  public environments$: Observable<Environments>;
  public cloudEnvironments$: Observable<Environments>;
  public instanceUrls$: Observable<
    Record<string, { webUrl: string; localUrl: string }>
  >;
  public environmentsStatus$: Observable<EnvironmentsStatuses>;
  public settings$: Observable<Settings>;
  public menuSize = Config.defaultMainMenuSize;
  public editingName = false;
  public activeEnvironmentForm: UntypedFormGroup;
  private manualDragEnabled$ = new BehaviorSubject(true);
  public dragEnabled$ = combineLatest([
    this.store.selectIsActiveEnvironmentEditable(),
    this.manualDragEnabled$
  ]).pipe(
    map(([isEditable, manualDragEnabled]) => isEditable && manualDragEnabled)
  );
  public logsRecording$ = this.eventsService.logsRecording$;
  public user$ = this.store.select('user');
  public sync$ = this.store.select('sync');
  public remoteBanner$ = combineLatest([
    this.user$,
    this.sync$,
    this.store.select('workspaces'),
    this.settingsService.selectIsSelfHosted()
  ]).pipe(
    map(([user, sync, workspaces, isSelfHosted]) => {
      if (!user || user.plan === 'FREE' || !sync.status) {
        const reason = sync.offlineReason
          ? this.offlineReasonsLabels[sync.offlineReason]
          : !user
            ? 'not logged in.'
            : user.plan === 'FREE'
              ? 'free plan.'
              : 'please check your internet connection and credentials.';

        return {
          message: `Disconnected: ${reason}`,
          lastDisconnectedAt: sync.lastDisconnectedAt
        };
      }

      return {
        message:
          isSelfHosted && workspaces.length === 0
            ? 'You do not have access to any workspace. Ask your team owner to add you to one.'
            : null,
        lastDisconnectedAt: null
      };
    }),
    distinctUntilChanged(
      (previous, current) =>
        previous.message === current.message &&
        previous.lastDisconnectedAt === current.lastDisconnectedAt
    ),
    auditTime(0),
    switchMap(({ message, lastDisconnectedAt }) => {
      if (!message) {
        return of(null);
      }

      const elapsed =
        lastDisconnectedAt === null ? 0 : Date.now() - lastDisconnectedAt;

      return of(message).pipe(delay(Math.max(0, 6000 - elapsed)));
    }),
    startWith(null)
  );
  public categories$: Observable<typeof this.categories>;
  public proPlansURL = Config.proPlansURL;
  public isCloudEnabled$: Observable<boolean>;
  public isConnected$ = this.user$.pipe(map((user) => !!user));
  public syncAlert$: Observable<string>;
  public clearRecentLocalEnvironmentsConfirm$ = new TimedBoolean();
  public isWeb = Config.isWeb;
  public window = window;
  public deployInstances$ = this.store.select('deployInstances');
  public workspaceMenu$ = combineLatest([
    this.store.select('workspaces'),
    this.store.select('environmentWorkspaceIds'),
    this.store.select('settings').pipe(
      filter(Boolean),
      map((settings) => settings.workspaceFilterId),
      distinctUntilChanged()
    )
  ]).pipe(
    map(([workspaces, environmentWorkspaceIds, selectedWorkspaceId]) => {
      const selectedWorkspace = workspaces.find(
        ({ id }) => id === selectedWorkspaceId
      );

      return {
        workspaces,
        environmentWorkspaceIds,
        workspacesById: Object.fromEntries(
          workspaces.map((workspace) => [workspace.id, workspace])
        ),
        selectedWorkspaceId: selectedWorkspace?.id ?? null,
        selectedWorkspace,
        multiple: workspaces.length > 1
      };
    })
  );
  public buildApiUrl = buildApiUrl;
  public alertLabels = {
    VERSION_TOO_OLD_WARNING:
      'We will soon not support your Mockoon version anymore. Please update.'
  };
  public commonDropdownMenuItems: DropdownMenuItem[] = [
    {
      label: this.isWeb ? 'Duplicate' : 'Duplicate to remote',
      icon: this.isWeb ? 'content_copy' : 'cloud',
      twoSteps: false,
      disabled$: () =>
        combineLatest([
          this.store.selectIsCloudEditable(),
          this.settingsService.selectCanCreateCloudEnvironment()
        ]).pipe(
          map(
            ([isEditable, canCreateCloudEnvironment]) =>
              !isEditable || !canCreateCloudEnvironment
          )
        ),
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.environmentsService.duplicateToCloud(environmentUuid).subscribe();
      }
    },
    ...(this.isWeb
      ? []
      : [
          {
            label: 'Duplicate to local',
            icon: 'content_copy',
            twoSteps: false,
            action: ({ environmentUuid }: dropdownMenuPayload) => {
              this.environmentsService
                .duplicateEnvironment(environmentUuid)
                .subscribe();
            }
          }
        ])
  ];
  public copyConfigurationDropdownMenuItems: DropdownMenuItem = {
    label: "Copy configuration to clipboard (Mockoon's JSON format)",
    icon: 'assignment',
    twoSteps: false,
    action: ({ environmentUuid }: dropdownMenuPayload) => {
      this.environmentsService.copyEnvironmentToClipboard(environmentUuid);
    }
  };

  public localEnvironmentDropdownMenuItems: (
    DropdownMenuItem | DropdownMenuSeparator
  )[] = [
    ...this.commonDropdownMenuItems,
    this.copyConfigurationDropdownMenuItems,
    {
      label: 'Reimport from OpenAPI/Swagger',
      icon: 'description',
      twoSteps: false,
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.uiService.openModal('openApiImport', {
          cloud: false,
          mode: 'reimport',
          environmentUuid
        });
      }
    },
    { separator: true },
    {
      label: 'Show data file in explorer/finder',
      icon: 'folder',
      twoSteps: false,
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.environmentsService.showEnvironmentFileInFolder(environmentUuid);
      }
    },
    {
      label: 'Move data file to folder',
      icon: 'folder_move',
      twoSteps: false,
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.environmentsService
          .moveEnvironmentFileToFolder(environmentUuid)
          .subscribe();
      }
    },
    {
      label: 'Close environment',
      icon: 'close',
      twoSteps: false,
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.environmentsService.closeEnvironment(environmentUuid).subscribe();
      }
    }
  ];
  private hasDeployment$ = (environmentUuid: string) =>
    this.store.select('deployInstances').pipe(
      map((deployInstances) => {
        return deployInstances.find(
          (instance) => instance.environmentUuid === environmentUuid
        );
      })
    );
  public cloudEnvironmentDropdownMenuItems: (
    DropdownMenuItem | DropdownMenuSeparator
  )[] = [
    ...this.commonDropdownMenuItems,
    {
      label: ({ environmentUuid }: dropdownMenuPayload) =>
        this.hasDeployment$(environmentUuid).pipe(
          map((hasDeployment) => {
            if (hasDeployment) {
              return 'Manage deployment';
            }

            return 'Deploy';
          })
        ),
      icon: ({ environmentUuid }: dropdownMenuPayload) =>
        this.hasDeployment$(environmentUuid).pipe(
          map((hasDeployment) => {
            if (hasDeployment) {
              return 'server_settings';
            }

            return 'backup';
          })
        ),
      twoSteps: false,
      disabled$: () =>
        combineLatest([
          this.store.select('user'),
          this.store.select('sync')
        ]).pipe(
          map(([user, sync]) => !user || user?.plan === 'FREE' || !sync?.status)
        ),
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.uiService.openModal('deploy', environmentUuid);
      }
    },
    {
      label: 'Self-host with CLI',
      icon: 'code',
      twoSteps: false,
      disabled$: () =>
        this.store
          .select('user')
          .pipe(
            map(
              (user) => !user || user?.plan === 'FREE' || user?.plan === 'SOLO'
            )
          ),
      hidden$: () => this.settingsService.selectIsSelfHosted(),
      disabledLabel$: () =>
        of('Self-host with CLI (Team and Enterprise plans only)'),
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.uiService.openModal('selfHostingInstructions', environmentUuid);
      }
    },
    this.copyConfigurationDropdownMenuItems,
    {
      label: 'Reimport from OpenAPI/Swagger',
      icon: 'description',
      twoSteps: false,
      disabled$: () =>
        this.store
          .selectIsCloudEditable()
          .pipe(map((isEditable) => !isEditable)),
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.uiService.openModal('openApiImport', {
          cloud: true,
          mode: 'reimport',
          environmentUuid
        });
      }
    },
    ...(this.isWeb
      ? []
      : [
          { separator: true },
          {
            label: 'Show local backup data file in explorer/finder',
            icon: 'folder',
            twoSteps: false,
            action: ({ environmentUuid }: dropdownMenuPayload) => {
              this.environmentsService.showEnvironmentFileInFolder(
                environmentUuid
              );
            }
          },
          {
            label: 'Delete from remote and convert to local',
            icon: 'cloud_remove',
            twoSteps: false,
            disabled$: () =>
              this.store
                .selectIsCloudEditable()
                .pipe(map((isEditable) => !isEditable)),
            action: ({ environmentUuid }: dropdownMenuPayload) => {
              this.environmentsService
                .convertCloudToLocal(environmentUuid)
                .subscribe();
            }
          }
        ]),
    {
      label: this.isWeb ? 'Delete' : 'Delete from remote and close',
      icon: this.isWeb ? 'delete' : 'cloud_remove',
      twoSteps: false,
      disabled$: () =>
        this.store
          .selectIsCloudEditable()
          .pipe(map((isEditable) => !isEditable)),
      action: ({ environmentUuid }: dropdownMenuPayload) => {
        this.environmentsService.deleteFromCloud(environmentUuid).subscribe();
      }
    }
  ];
  public instances$ = this.store.select('deployInstances').pipe(
    map((deployInstances) =>
      deployInstances.reduce((instances, instance) => {
        instances[instance.environmentUuid] = instance;

        return instances;
      }, {})
    )
  );
  private cannotCreateCloudEnv$ = combineLatest([
    this.sync$.pipe(map((sync) => !sync?.status)),
    this.store.selectIsQuotaReached(),
    this.settingsService.selectCanCreateCloudEnvironment()
  ]).pipe(
    map(
      ([isOffline, isQuotaReached, canCreate]) =>
        isOffline || isQuotaReached || !canCreate
    )
  );

  public cloudDropdownMenuItems: DropdownMenuElement[] = [
    {
      label: 'New remote environment',
      icon: 'cloud_add',
      twoSteps: false,
      action: () => {
        this.environmentsService.addCloudEnvironment(null, true).subscribe();
      },
      disabled$: () => this.cannotCreateCloudEnv$
    },
    ...(!this.isWeb
      ? [
          {
            label: 'New remote environment from local file',
            icon: 'folder_open',
            twoSteps: false,
            action: () => {
              this.environmentsService
                .addCloudEnvironmentFromLocalFile()
                .subscribe();
            },
            disabled$: () => this.cannotCreateCloudEnv$
          }
        ]
      : []),
    {
      label: 'New remote environment from OpenAPI/Swagger',
      icon: 'description',
      twoSteps: false,
      action: () => {
        this.uiService.openModal('openApiImport', {
          mode: 'import',
          cloud: true
        });
      },
      disabled$: () => this.cannotCreateCloudEnv$
    }
  ];
  public localDropdownMenuItems$: Observable<DropdownMenuElement[]>;
  public offlineReasonsLabels = {
    [SyncErrors.TOO_MANY_DEVICES]:
      'too many devices connected. Close another web or desktop session and try reconnecting.',
    [SyncErrors.VERSION_TOO_OLD]:
      'your Mockoon version is too old, please update.',
    [SyncDisconnectReasons.ROOM_INCOMPATIBLE_VERSION]:
      'your sync space was updated and is not compatible with your current version of Mockoon, please update.',
    [SyncDisconnectReasons.LICENSE_EXPIRED]:
      'your Mockoon Pro license has expired.'
  };

  private localDropdownMenuStaticItems: DropdownMenuElement[] = [
    {
      label: 'New local environment',
      icon: 'note_add',
      twoSteps: false,
      action: () => {
        this.environmentsService
          .addEnvironment({ setActive: true })
          .subscribe();
      }
    },
    {
      label: 'Open local environment',
      icon: 'folder_open',
      twoSteps: false,
      action: () => {
        this.environmentsService.openEnvironment().subscribe();
      }
    },
    {
      label: 'New local environment from OpenAPI/Swagger',
      icon: 'description',
      twoSteps: false,
      action: () => {
        this.uiService.openModal('openApiImport', {
          mode: 'import',
          cloud: false
        });
      }
    },
    {
      separator: true
    }
  ];
  private categories: {
    id: EnvironmentsCategories;
    label: string;
    collapsed: boolean;
  }[];

  constructor() {
    this.settings$ = this.store
      .select('settings')
      .pipe(filter(Boolean), distinctUntilChanged());
    this.localDropdownMenuItems$ = this.settings$.pipe(
      map((settings) => settings.recentLocalEnvironments),
      map((recentLocalEnvironments) => {
        const recentLocalEnvironmentsMenuItems =
          recentLocalEnvironments.map<DropdownMenuElement>(
            (recentLocalEnvironment: RecentLocalEnvironment) => ({
              label: recentLocalEnvironment.name,
              subLabel: recentLocalEnvironment.path,
              icon: null,
              twoSteps: false,
              action: () => {
                this.environmentsService
                  .openEnvironment(recentLocalEnvironment.path)
                  .subscribe();
              }
            })
          );

        return [
          ...this.localDropdownMenuStaticItems,
          ...recentLocalEnvironmentsMenuItems,
          ...(recentLocalEnvironmentsMenuItems.length > 0
            ? []
            : [
                {
                  label: 'No recent local environments',
                  icon: null,
                  twoSteps: false,
                  disabled$: () => of(true)
                }
              ]),
          {
            separator: true
          },
          {
            label: 'Clear recently opened',
            icon: 'delete',
            twoSteps: true,
            confirmIcon: 'delete',
            confirmLabel: 'Confirm',
            action: () => {
              this.settingsService.updateSettings({
                recentLocalEnvironments: []
              });
            }
          }
        ];
      })
    );
    this.activeEnvironment$ = this.store
      .selectActiveEnvironment()
      .pipe(filter((environment) => !!environment));
    this.environments$ = combineLatest([
      this.store.select('environments'),
      this.settings$
    ]).pipe(
      map(([environments, settings]) =>
        environments.filter((environment) =>
          settings.environments.find(
            (settingEnvironment) =>
              settingEnvironment.uuid === environment.uuid &&
              !settingEnvironment.cloud
          )
        )
      )
    );
    this.cloudEnvironments$ = combineLatest([
      this.store.select('environments').pipe(distinctUntilChanged()),
      this.settings$,
      this.workspaceMenu$
    ]).pipe(
      map(([environments, settings, workspaceMenu]) =>
        environments.filter(
          (environment) =>
            settings.environments.find(
              (settingEnvironment) =>
                settingEnvironment.uuid === environment.uuid &&
                settingEnvironment.cloud
            ) &&
            (workspaceMenu.selectedWorkspaceId === null ||
              workspaceMenu.environmentWorkspaceIds[environment.uuid] ===
                workspaceMenu.selectedWorkspaceId)
        )
      )
    );
    this.environmentsStatus$ = this.store.select('environmentsStatus');
    this.categories$ = this.settings$.pipe(
      map((settings) => {
        const sortedCategories = this.categories.sort(
          (itemA, itemB) =>
            settings.environmentsCategoriesOrder.indexOf(itemA.id) -
            settings.environmentsCategoriesOrder.indexOf(itemB.id)
        );

        return sortedCategories.map((category) => ({
          ...category,
          collapsed: settings.environmentsCategoriesCollapsed[category.id]
        }));
      })
    );
    this.syncAlert$ = this.sync$.pipe(
      map((sync) => {
        // if we have an alert from the server, display it
        if (sync.alert) {
          return sync.alert;
        }

        return null;
      })
    );
    this.isCloudEnabled$ = this.user$.pipe(
      map((user) => user && user.plan !== 'FREE')
    );

    this.categories = [
      {
        id: 'cloud',
        label: 'Remote',
        collapsed: false
      }
    ];

    if (!this.isWeb) {
      this.categories.push({
        id: 'local',
        label: 'Local',
        collapsed: false
      });
    }

    this.instanceUrls$ = combineLatest([
      this.store.select('environments'),
      this.store.select('deployInstances')
    ]).pipe(
      map(([environments, deployInstances]) => {
        return environments.reduce((instanceUrls, environment) => {
          const instance = deployInstances.find(
            (deployInstance) =>
              deployInstance.environmentUuid === environment.uuid
          );

          instanceUrls[environment.uuid] = buildApiUrl({
            environment,
            instance
          });

          return instanceUrls;
        }, {});
      })
    );

    this.activeEnvironmentForm = this.formBuilder.group({
      name: new UntypedFormControl('')
    });

    // send new activeEnvironmentForm values to the store, one by one
    merge(
      ...Object.keys(this.activeEnvironmentForm.controls).map((controlName) =>
        this.activeEnvironmentForm.get(controlName).valueChanges.pipe(
          map((newValue) => ({
            [controlName]: newValue
          }))
        )
      )
    )
      .pipe(
        tap((newProperty) => {
          this.environmentsService.updateActiveEnvironment(newProperty, true);
        }),
        takeUntilDestroyed()
      )
      .subscribe();

    // subscribe to active environment changes to reset the form
    this.activeEnvironment$
      .pipe(
        filter((environment) => !!environment),
        distinctUntilKeyChanged('uuid'),
        tap((activeEnvironment) => {
          this.activeEnvironmentForm.setValue(
            {
              name: activeEnvironment.name
            },
            { emitEvent: false }
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe();
    this.store
      .selectIsActiveEnvironmentEditable()
      .pipe(
        tap((isEditable) => {
          if (isEditable) {
            this.activeEnvironmentForm.enable({ emitEvent: false });
          } else {
            this.activeEnvironmentForm.disable({ emitEvent: false });
          }
        }),
        takeUntilDestroyed()
      )
      .subscribe();
  }

  public enableDrag(enable: boolean) {
    this.manualDragEnabled$.next(enable);
  }

  public filterByWorkspace(workspaceId: number | null) {
    this.settingsService.updateSettings({ workspaceFilterId: workspaceId });
  }

  /**
   * Callback called when reordering environments
   *
   * @param reorderAction
   */
  public reorganizeEnvironments(reorderAction: ReorderAction) {
    this.environmentsService.reorderItems(
      reorderAction as ReorderAction<string>,
      ReorderableContainers.ENVIRONMENTS
    );
  }

  /**
   * Callback called when reordering environments categories
   *
   * @param reorderAction
   */
  public reorganizeEnvironmentsCategories(reorderAction: ReorderAction) {
    this.settingsService.reorganizeEnvironmentsCategories(
      reorderAction as ReorderAction<string>
    );
  }

  /**
   * Mark a category as collapsed and update the settings
   *
   * @param categoryId
   * @param collapsed
   */
  public collapseCategory(
    categoryId: EnvironmentsCategories,
    collapsed: boolean
  ) {
    this.settingsService.updateSettings({
      environmentsCategoriesCollapsed: {
        ...this.store.get('settings').environmentsCategoriesCollapsed,
        [categoryId]: !collapsed
      }
    });
  }

  /**
   * Select the active environment
   */
  public selectEnvironment(environmentUUID: string) {
    this.environmentsService.setActiveEnvironment(environmentUUID);
  }

  public cloudReconnect() {
    this.syncService.reconnect();
  }

  public login(event: MouseEvent) {
    event.preventDefault();

    this.userService.startLoginFlow();
  }

  public openManageInstancesModal() {
    this.uiService.openModal('manageInstances', { refresh: true });
  }

  public copyUrlToClipboard(
    environment: Environment,
    instance: DeployInstance,
    urlName: 'webUrl' | 'localUrl',
    event: MouseEvent
  ) {
    event.stopPropagation();

    const urls = buildApiUrl({
      environment,
      instance,
      includeProtocol: true,
      includePrefix: true
    });

    navigator.clipboard.writeText(urls[urlName]);
  }
}
