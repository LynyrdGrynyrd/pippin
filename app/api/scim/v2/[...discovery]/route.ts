import { core, error, list, missing, pageLimit, reply, userSchema, withDirectory } from '../_directory';

const config = {
  schemas: [core + 'ServiceProviderConfig'],
  patch: { supported: true },
  bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
  filter: { supported: true, maxResults: pageLimit },
  changePassword: { supported: false },
  sort: { supported: false },
  etag: { supported: false },
  authenticationSchemes: [{
    type: 'oauthbearertoken', name: 'OAuth Bearer Token', primary: true,
    description: 'Send the company directory token in the Authorization header.',
    specUri: 'https://www.rfc-editor.org/rfc/rfc6750',
  }],
};

const resource = {
  schemas: [core + 'ResourceType'], id: 'User', name: 'User', endpoint: '/Users', schema: userSchema,
};

const defaults = {
  type: 'string', multiValued: false, required: false, caseExact: false,
  mutability: 'readWrite', returned: 'default', uniqueness: 'none',
};
const schema = {
  schemas: [core + 'Schema'], id: userSchema, name: 'User',
  attributes: [
    { ...defaults, name: 'userName', required: true, uniqueness: 'server', description: 'Member email address.' },
    { ...defaults, name: 'externalId', required: true, caseExact: true, mutability: 'immutable', uniqueness: 'server',
      description: 'Exact OIDC subject for this company and client.' },
    { ...defaults, name: 'displayName', description: 'Name shown to team members.' },
    { ...defaults, name: 'active', type: 'boolean', description: 'Replacing active with false permanently removes the member.' },
  ],
};

export async function GET(req: Request, { params }: { params: Promise<{ discovery: string[] }> }) {
  const { discovery } = await params;
  const [name, id] = discovery;
  return withDirectory(req, () => {
    const query = new URL(req.url).searchParams;
    if (query.has('filter')) return error(400, 'Discovery does not support filters.', 'invalidFilter');
    if (name === 'ServiceProviderConfig' && !id) return reply(config);
    const record = name === 'Schemas' ? schema : name === 'ResourceTypes' ? resource : null;
    if (!record || discovery.length > 2) return missing();
    if (!id) return list(query, [record]);
    return id === record.id ? reply(record) : missing();
  });
}
