import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { getProject, listProjects, settled } from '@/composition/mcp/portfolio-answers';
import { jiraIdea, purchaseComparison, sapItemUrl, teamsMessage } from './mappings';

/** The same API answers a team would get, always from the original fictional records. */
export function connectorExamples() {
  const data = settled(MATERIALS_SET);
  const { project } = getProject(data, 'proj-hffr-pa6');
  const site = 'https://materials.example.test';
  const item = {
    PurchaseOrder: '4500000099', PurchaseOrderItem: '00010', NetPriceAmount: '42.50',
    NetPriceQuantity: '10', OrderPriceUnit: 'KG', DocumentCurrency: 'USD',
  };
  const purchaseSource = sapItemUrl('https://orders.example.test', item.PurchaseOrder, item.PurchaseOrderItem);
  return {
    projects: listProjects(data, {}).projects,
    idea: jiraIdea('https://board.example.test', 'LAB-42', {
      key: 'LAB-42', fields: { summary: 'Try recycled nylon in the battery frame trial.' },
    }),
    message: teamsMessage(site, project),
    comparison: purchaseComparison(`${site}/api/v1/projects/${project.id}`, project, 'Testing', purchaseSource, { d: item }),
  };
}
