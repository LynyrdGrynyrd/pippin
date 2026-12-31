import { ConnectorError, runConnector } from './run';

runConnector(process.argv.slice(2), process.env).then(
  (result) => console.log(result),
  (error: unknown) => {
    // Network errors and schema issues may contain private URLs, headers or source records.
    console.error(error instanceof ConnectorError ? error.message : 'Connector failed. Check the input and response format.');
    process.exitCode = 1;
  },
);
