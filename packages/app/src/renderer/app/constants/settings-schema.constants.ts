import { DeployRegions } from '@mockoon/cloud';
import { defaultEnvironmentVariablesPrefix } from '@mockoon/commons';
import * as Joi from 'joi';
import { Config } from 'src/renderer/config';
import {
  EnvironmentDescriptor,
  FileWatcherOptions,
  RecentLocalEnvironment,
  Settings
} from 'src/shared/models/settings.model';

export const SettingsDefault: Settings = {
  theme: 'dark',
  welcomeShown: false,
  apiUrl: '',
  maxLogsPerEnvironment: Config.defaultMaxLogsPerEnvironment,
  truncateRouteName: true,
  mainMenuSize: Config.defaultMainMenuSize,
  secondaryMenuSize: Config.defaultSecondaryMenuSize,
  fakerLocale: 'en',
  fakerSeed: null,
  lastChangelog: Config.appVersion,
  environments: [],
  disabledRoutes: {},
  collapsedFolders: {},
  storagePrettyPrint: true,
  fileWatcherEnabled: FileWatcherOptions.DISABLED,
  dialogWorkingDir: '',
  startEnvironmentsOnLoad: false,
  logTransactions: false,
  environmentsCategoriesOrder: ['local', 'cloud'],
  environmentsCategoriesCollapsed: {
    local: false,
    cloud: false
  },
  envVarsPrefix: defaultEnvironmentVariablesPrefix,
  activeEnvironmentUuid: null,
  workspaceFilterId: null,
  enableRandomLatency: false,
  recentLocalEnvironments: [],
  displayLogsIsoTimestamp: false,
  deployPreferredRegion: null,
  commandPaletteRecentCommands: []
};

export const SettingsSchema = Joi.object<Settings, true>({
  theme: Joi.string()
    .valid('dark', 'light')
    .default(SettingsDefault.theme)
    .failover(SettingsDefault.theme),
  welcomeShown: Joi.boolean().failover(SettingsDefault.welcomeShown).required(),
  apiUrl: Joi.string().allow('').failover(SettingsDefault.apiUrl).required(),
  maxLogsPerEnvironment: Joi.number()
    .min(1)
    .max(Config.maxLogsPerEnvironmentLimit)
    .failover(SettingsDefault.maxLogsPerEnvironment)
    .required(),
  truncateRouteName: Joi.boolean()
    .failover(SettingsDefault.truncateRouteName)
    .required(),
  mainMenuSize: Joi.number()
    .min(Config.defaultMainMenuSize)
    .failover(SettingsDefault.mainMenuSize)
    .required(),
  secondaryMenuSize: Joi.number()
    .min(Config.defaultSecondaryMenuSize)
    .failover(SettingsDefault.secondaryMenuSize)
    .required(),
  fakerLocale: Joi.string().failover(SettingsDefault.fakerLocale).required(),
  fakerSeed: Joi.number()
    .allow(null)
    .failover(SettingsDefault.fakerSeed)
    .required(),
  lastChangelog: Joi.string()
    .failover(SettingsDefault.lastChangelog)
    .required(),
  environments: Joi.array()
    .items(
      Joi.object<EnvironmentDescriptor, true>({
        uuid: Joi.string().uuid().required(),
        path: Joi.string().required(),
        cloud: Joi.boolean().failover(false).required(),
        lastServerHash: Joi.string().allow(null).failover(null).required()
      }),
      Joi.any().strip()
    )
    .failover(SettingsDefault.environments)
    .required(),
  disabledRoutes: Joi.object<Settings['disabledRoutes']>()
    .pattern(
      Joi.string(),
      Joi.array().items(Joi.string(), Joi.any().strip()).failover([])
    )
    .required()
    .failover(SettingsDefault.disabledRoutes),
  collapsedFolders: Joi.object<Settings['collapsedFolders']>()
    .pattern(
      Joi.string(),
      Joi.array().items(Joi.string(), Joi.any().strip()).failover([])
    )
    .required()
    .failover(SettingsDefault.collapsedFolders),
  storagePrettyPrint: Joi.boolean()
    .failover(SettingsDefault.storagePrettyPrint)
    .required(),
  fileWatcherEnabled: Joi.string()
    .valid(
      FileWatcherOptions.DISABLED,
      FileWatcherOptions.PROMPT,
      FileWatcherOptions.AUTO
    )
    .failover(SettingsDefault.fileWatcherEnabled)
    .required(),
  dialogWorkingDir: Joi.string()
    .failover(SettingsDefault.dialogWorkingDir)
    .required(),
  startEnvironmentsOnLoad: Joi.boolean()
    .failover(SettingsDefault.startEnvironmentsOnLoad)
    .required(),
  logTransactions: Joi.boolean()
    .failover(SettingsDefault.logTransactions)
    .required(),
  environmentsCategoriesOrder: Joi.array()
    .items(Joi.string().valid('cloud', 'local'), Joi.any().strip())
    .failover(SettingsDefault.environmentsCategoriesOrder)
    .required(),
  environmentsCategoriesCollapsed: Joi.object<
    Settings['environmentsCategoriesCollapsed'],
    true
  >({
    cloud: Joi.boolean().required(),
    local: Joi.boolean().required()
  })
    .failover(SettingsDefault.environmentsCategoriesCollapsed)
    .required(),
  envVarsPrefix: Joi.string()
    .allow('')
    .failover(SettingsDefault.envVarsPrefix)
    .required(),
  activeEnvironmentUuid: Joi.string()
    .uuid()
    .allow(null)
    .failover(SettingsDefault.activeEnvironmentUuid)
    .required(),
  workspaceFilterId: Joi.number()
    .integer()
    .positive()
    .allow(null)
    .failover(SettingsDefault.workspaceFilterId)
    .required(),
  enableRandomLatency: Joi.boolean()
    .failover(SettingsDefault.enableRandomLatency)
    .required(),
  recentLocalEnvironments: Joi.array()
    .items(
      Joi.object<RecentLocalEnvironment, true>({
        name: Joi.string().required(),
        path: Joi.string().required()
      }),
      Joi.any().strip()
    )
    .failover(SettingsDefault.recentLocalEnvironments)
    .required(),
  displayLogsIsoTimestamp: Joi.boolean()
    .failover(SettingsDefault.displayLogsIsoTimestamp)
    .required(),
  deployPreferredRegion: Joi.string()
    .valid(
      DeployRegions.US,
      DeployRegions.CA,
      DeployRegions.EU,
      DeployRegions.ASIA,
      DeployRegions.AU,
      DeployRegions.SA
    )
    .failover(SettingsDefault.deployPreferredRegion)
    .required(),
  commandPaletteRecentCommands: Joi.array()
    .items(Joi.string(), Joi.any().strip())
    .failover(SettingsDefault.commandPaletteRecentCommands)
    .required()
})
  .failover(SettingsDefault)
  .default(SettingsDefault)
  .options({ stripUnknown: true });
