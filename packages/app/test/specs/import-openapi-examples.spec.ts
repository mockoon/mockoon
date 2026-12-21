import { Environment, ResponseMode } from '@mockoon/commons';
import { readFile } from 'node:fs/promises';
import { resolve } from 'path';
import { mockOpenDialog, mockSaveDialog } from '../libs/electron-mocks';
import environments from '../libs/environments';
import utils from '../libs/utils';

describe('OpenAPI example import option', () => {
  for (const useExamples of [false, true]) {
    it(`imports with the examples checkbox ${useExamples ? 'checked' : 'unchecked'}`, async () => {
      await environments.localAddFromOpenApi();
      await mockOpenDialog(
        resolve('../commons/test/data/openapi/response-examples.yaml')
      );
      await environments.browseOpenApi();

      const checkbox = $('#useOpenApiExamples');
      await expect(checkbox).not.toBeSelected();
      if (useExamples) {
        await checkbox.click();
        await expect(checkbox).toBeSelected();
      }

      const outputPath = resolve(
        `./tmp/storage/import-examples-${useExamples}.json`
      );
      await mockSaveDialog(outputPath);
      await environments.importOpenApi();
      await environments.assertActiveMenuEntryText('Response examples');
      await utils.waitForAutosave();

      const environment: Environment = JSON.parse(
        await readFile(outputPath, 'utf8')
      );
      const route = environment.routes.find(
        (entry) => entry.endpoint === 'examples'
      );
      expect(route.responses.length).toEqual(useExamples ? 2 : 3);
      expect(route.responseMode).toEqual(
        useExamples ? ResponseMode.RANDOM : null
      );
      expect(
        route.responses
          .slice(useExamples ? 0 : 1)
          .map((response) => JSON.parse(response.body))
      ).toEqual([{ source: 'first' }, { source: 'second' }]);
      const exampleOnly = environment.routes.find(
        (entry) => entry.endpoint === 'examples-only'
      );
      expect(exampleOnly.responses.length).toEqual(2);
      expect(exampleOnly.responseMode).toEqual(ResponseMode.RANDOM);
      await environments.close(1);
    });
  }
});
