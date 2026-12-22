import { deepEqual, equal, rejects } from 'node:assert';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin, resolve as pathResolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  createFileDialogApprovalStore,
  isAllowedOpenFileExtension,
  isNetworkOrUriPath,
  isValidIPCSender,
  parseAllowedExternalUrl,
  resolveOpenFileTarget
} from '../../src/main/libs/security';
import { normalizeApiUrl } from '../../src/shared/libs/url';

describe('Main process IPC and URL security helpers', () => {
  describe('isValidIPCSender', () => {
    const mainFrame = { url: 'file:///app/renderer/index.html' };
    const webContents = { mainFrame } as any;
    const mainWindow = {
      isDestroyed: () => false,
      webContents
    } as any;

    it('should allow IPC events from mainWindow mainFrame with file:// URL', () => {
      equal(
        isValidIPCSender(
          { sender: webContents, senderFrame: mainFrame as any },
          mainWindow
        ),
        true
      );
    });

    it('should reject IPC events from subframes, different senders, or non-file URLs', () => {
      equal(
        isValidIPCSender(
          {
            sender: webContents,
            senderFrame: { url: 'https://evil.example/' } as any
          },
          mainWindow
        ),
        false
      );
      equal(
        isValidIPCSender(
          {
            sender: webContents,
            senderFrame: { url: 'file:///app/renderer/index.html' } as any
          },
          mainWindow
        ),
        false
      );
      equal(
        isValidIPCSender(
          { sender: {} as any, senderFrame: mainFrame as any },
          mainWindow
        ),
        false
      );
      equal(
        isValidIPCSender(
          { sender: webContents, senderFrame: mainFrame as any },
          { isDestroyed: () => true, webContents } as any
        ),
        false
      );
    });
  });

  describe('isNetworkOrUriPath', () => {
    it('should reject UNC paths, URI schemes, empty strings, and null bytes', () => {
      equal(isNetworkOrUriPath('\\\\attacker\\share\\file.txt'), true);
      equal(isNetworkOrUriPath('//attacker/share/file.txt'), true);
      equal(isNetworkOrUriPath('\\\\?\\UNC\\server\\share'), true);
      equal(isNetworkOrUriPath('file:///etc/passwd'), true);
      equal(isNetworkOrUriPath('smb://server/share'), true);
      equal(isNetworkOrUriPath(''), true);
      equal(isNetworkOrUriPath('test\0.txt'), true);
    });

    it('should allow standard Windows and POSIX local paths', () => {
      equal(isNetworkOrUriPath('C:\\Users\\test\\env.json'), false);
      equal(isNetworkOrUriPath('/tmp/response.json'), false);
      equal(isNetworkOrUriPath('./data/sample.json'), false);
    });
  });

  describe('isAllowedOpenFileExtension & resolveOpenFileTarget', () => {
    it('should only allow harmless text/data extensions for direct open', () => {
      equal(isAllowedOpenFileExtension('/tmp/data.json'), true);
      equal(isAllowedOpenFileExtension('/tmp/feed.xml'), true);
      equal(isAllowedOpenFileExtension('/tmp/spec.yaml'), true);
      equal(isAllowedOpenFileExtension('/tmp/notes.txt'), true);
      equal(isAllowedOpenFileExtension('/tmp/evil.desktop'), false);
      equal(isAllowedOpenFileExtension('C:\\temp\\run.exe '), false);
      equal(isAllowedOpenFileExtension('/tmp/script.sh'), false);
      equal(isAllowedOpenFileExtension('/tmp/image.png'), false);
    });

    it('should allow direct open for harmless formats and fall back to folder reveal for others', async () => {
      const tempRoot = realpathSync(
        mkdtempSync(pathJoin(tmpdir(), 'mockoon-open-test-'))
      );

      try {
        const jsonPath = pathJoin(tempRoot, 'payload.json');
        const xmlPath = pathJoin(tempRoot, 'payload.xml');
        const desktopPath = pathJoin(tempRoot, 'evil.desktop');
        const disguisedPath = pathJoin(tempRoot, 'benign.txt');
        const dirPath = pathJoin(tempRoot, 'subdir');

        writeFileSync(jsonPath, '{"ok":true}', 'utf-8');
        writeFileSync(xmlPath, '<ok/>', 'utf-8');
        writeFileSync(desktopPath, '[Desktop Entry]\nExec=id\n', 'utf-8');
        mkdirSync(dirPath);

        deepEqual(await resolveOpenFileTarget(jsonPath), {
          path: pathResolve(jsonPath),
          allowDirectOpen: true
        });
        deepEqual(await resolveOpenFileTarget(xmlPath), {
          path: pathResolve(xmlPath),
          allowDirectOpen: true
        });
        deepEqual(await resolveOpenFileTarget(desktopPath), {
          path: pathResolve(desktopPath),
          allowDirectOpen: false
        });

        await rejects(
          resolveOpenFileTarget(dirPath),
          /Rejected non-regular file/
        );

        await rejects(
          resolveOpenFileTarget('\\\\attacker\\share\\file.txt'),
          /Rejected network or URI path/
        );

        try {
          symlinkSync(desktopPath, disguisedPath);
          deepEqual(await resolveOpenFileTarget(disguisedPath), {
            path: pathResolve(desktopPath),
            allowDirectOpen: false
          });
        } catch (error: unknown) {
          // On Windows without Developer Mode / admin, file symlinks throw EPERM
          if ((error as NodeJS.ErrnoException)?.code !== 'EPERM') {
            throw error;
          }
        }
      } finally {
        rmSync(tempRoot, { recursive: true, force: true });
      }
    });
  });

  describe('parseAllowedExternalUrl & normalizeApiUrl', () => {
    it('should allow only http/https URLs for general external links', () => {
      equal(
        parseAllowedExternalUrl('https://mockoon.com/docs/')?.href,
        'https://mockoon.com/docs/'
      );
      equal(
        parseAllowedExternalUrl('http://example.com/')?.href,
        'http://example.com/'
      );
      equal(parseAllowedExternalUrl('file:///etc/passwd'), null);
      equal(parseAllowedExternalUrl('javascript:alert(1)'), null);
      equal(parseAllowedExternalUrl('ms-msdt:/id PCWDiagnostic'), null);
      equal(parseAllowedExternalUrl('not-a-url'), null);
    });

    it('should enforce https except loopback for auth URLs and normalizeApiUrl', () => {
      equal(
        parseAllowedExternalUrl('https://mockoon.com/login/', {
          requireHttpsExceptLoopback: true
        })?.href,
        'https://mockoon.com/login/'
      );
      equal(
        parseAllowedExternalUrl('http://localhost:5003/login', {
          requireHttpsExceptLoopback: true
        })?.href,
        'http://localhost:5003/login'
      );
      equal(
        parseAllowedExternalUrl('http://sub.localhost:5003/login', {
          requireHttpsExceptLoopback: true
        })?.href,
        'http://sub.localhost:5003/login'
      );
      equal(
        parseAllowedExternalUrl('http://mockoon.internal:5003/login', {
          requireHttpsExceptLoopback: true
        }),
        null
      );

      equal(
        normalizeApiUrl('https://api.example.com'),
        'https://api.example.com/'
      );
      equal(normalizeApiUrl('http://127.0.0.1:5003'), 'http://127.0.0.1:5003/');
      equal(normalizeApiUrl('http://api.example.com'), null);
    });
  });

  describe('createFileDialogApprovalStore', () => {
    it('should authorize only dialog-approved paths and handle json extension replacement', () => {
      const store = createFileDialogApprovalStore();
      const readPath = pathResolve('./openapi.yaml');
      const writePathWithoutExt = pathResolve('./exported-env');
      const writePathWithJson = pathResolve('./exported-env.json');

      equal(store.isReadPathApproved(readPath), false);
      equal(store.isWritePathApproved(writePathWithJson), false);

      store.approveReadPath(readPath);
      store.approveWritePath(writePathWithoutExt, true);

      equal(store.isReadPathApproved(readPath), true);
      equal(store.isWritePathApproved(writePathWithoutExt), true);
      equal(store.isWritePathApproved(writePathWithJson), true);
      equal(store.isReadPathApproved('/etc/passwd'), false);
      equal(store.isWritePathApproved('/tmp/mockoon-rce.desktop'), false);

      store.clear();
      equal(store.isReadPathApproved(readPath), false);
      equal(store.isWritePathApproved(writePathWithJson), false);
    });
  });
});
