import { Command, Flags } from '@oclif/core';
import { promises as fs } from 'fs';
import { parseDataFile } from '../libs/data';

export default class Import extends Command {
  public static override description =
    'Import a Swagger v2/OpenAPI v3 specification file (YAML or JSON)';

  public static override examples = [
    '$ mockoon-cli import --input ~/data.json --output ./output.json',
    '$ mockoon-cli import --input ~/data.json --output ./output.json --prettify'
  ];

  public static override flags = {
    input: Flags.string({
      char: 'i',
      description: 'Path or URL to your Swagger v2/OpenAPI v3 file',
      required: true
    }),
    output: Flags.string({
      char: 'o',
      description:
        'Generated Mockoon path and name (e.g. `./environment.json`)',
      required: true
    }),
    prettify: Flags.boolean({
      char: 'p',
      description: 'Prettify output',
      default: false
    }),
    'openapi-examples': Flags.boolean({
      description:
        'Use OpenAPI examples instead of schemas when available, with random response selection',
      default: false
    }),
    'disable-external-refs': Flags.boolean({
      description:
        'Disable fetching of external HTTP/HTTPS $ref references when importing OpenAPI specifications',
      default: false
    })
  };

  public async run(): Promise<void> {
    const { flags: userFlags } = await this.parse(Import);

    try {
      const parsedEnvironment = await parseDataFile(userFlags.input, {
        disableExternalRefs: userFlags['disable-external-refs'],
        useExamples: userFlags['openapi-examples']
      });

      const data: string = JSON.stringify(
        parsedEnvironment.environment,
        null,
        userFlags.prettify ? 2 : 0
      );

      await fs.writeFile(userFlags.output, data, 'utf-8');
    } catch (error) {
      if (error instanceof Error) {
        this.error(error.message);
      }
    }
  }
}
