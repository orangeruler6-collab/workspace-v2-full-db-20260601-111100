// Small spot illustrations. Use round joins at native size to keep the outline
// intact at 16–22px. Paths share an ink outline and solid pastel fills.
const gold = '#ffda64'
const orange = '#ffad66'
const rose = '#ffabb4'
const leaf = '#91dba6'
const sea = '#94d7e9'
const lilac = '#c3b6f6'
const paper = '#fff9dd'
const plain = 'none'

const camera = [
  [sea, 'M3 8Q3 6 6 6H13Q16 6 16 9V17Q16 19 13 19H6Q3 19 3 16Z'],
  [gold, 'M16 10L21 7V18L16 15Z'],
  [paper, 'M8 10L12 12.5 8 15Z']
]
const book = [
  [leaf, 'M4 5Q4 3 7 3H18Q20 3 20 6V21H7Q4 21 4 18Z'],
  [paper, 'M20 17H7Q4 17 4.5 19Q5 21 7 21H20'],
  [plain, 'M8.5 8H16M8.5 11H14']
]
const chat = [
  [rose, 'M12 3Q22 3 22 11Q22 19 12 19L9 18.6 4 21 5.1 16.8Q2 15 2 11Q2 3 12 3Z'],
  [plain, 'M7.2 11H7.6M11.8 11H12.2M16.4 11H16.8']
]
const pencil = [
  [gold, 'M3 20.5L4 15 15.5 3.5Q17.4 1.7 20.2 4.2Q22.2 6.2 20.5 8.5L9 20Z'],
  [rose, 'M13.5 5.5L18.5 10.5M4 15L9 20'],
  [plain, 'M13 20.5H21']
]
const folder = [
  [orange, 'M2.5 17V6Q2.5 4 5 4H10L12.5 7H19Q21 7 21 10V17Z'],
  [gold, 'M2 11Q2 9.5 4 9.5H20Q22 9.5 22 11L21 18Q21 20 18 20H6Q3 20 3 18Z'],
  [plain, 'M9.7 13H14.3']
]
const bars = [
  [sea, 'M3 20V12Q3 11 4 11H7Q8 11 8 12V20Z'],
  [gold, 'M9.5 20V5Q9.5 4 11 4H13Q14.5 4 14.5 5V20Z'],
  [rose, 'M16 20V9Q16 8 17 8H20Q21 8 21 9V20Z']
]
const calendar = [
  [paper,'M3 7Q3 5 6 5H18Q21 5 21 7V18Q21 21 18 21H6Q3 21 3 18Z'],
  [rose, 'M3 10V7Q3 5 6 5H18Q21 5 21 7V10ZM8 3V7M16 3V7']
]
const star = [[gold,'M12 2Q13 2 15.2 8L21 9Q23 9.4 21.4 11L17.2 15.2 18.1 21Q18.1 22.3 16.3 21.5L12 19.1 7.2 21.3Q5.5 22.1 5.8 20.6L6.8 15 2.5 10.8Q1 9.4 3 9L8.4 8Q11 2 12 2Z']]
const people = [
  [gold,'M5.5 7.5a3.5 3.5 0 1 1 7 0a3.5 3.5 0 1 1-7 0ZM2 19Q2 13 9 13Q15 13 15 19Q15 21 8 21Q2 21 2 19Z'],
  [leaf,'M15 5.5A3 3 0 0 1 15.5 11M17 13Q22 14 22 18Q22 20 18 20']
]

export const paperIcons = {
  home: [
    [gold, 'M5 9V19Q5 21 7 21H17Q19 21 19 19V9L12 3Z'],
    [rose, 'M2 10L10.5 2.9Q12 1.8 13.5 2.9L22 10 20 12.5 12 6 4 12.5Z'],
    [paper, 'M9.5 21V16A2.5 2.5 0 0 1 14.5 16V21Z']
  ],
  importedDouyinHotlist: camera, styleDouyinHotlist: camera,
  hotspotRadar: [
    [orange,'M12 2Q10 9 6 10L5 7Q1 12 4 17Q6 22 12 22Q20 22 20.5 14Q21 9 17 6L16 9Q16 4 12 2Z'],
    [gold,'M12 12Q16 16 15.5 18Q15.5 21.5 12 21.5Q8 21.5 8 18Q8 16 12 12Z']
  ],
  ideoboard: [
    [gold,'M9 17Q9 15 6.5 12.5A7 7 0 1 1 17.5 12.5Q15 15 15 17Z'],
    [leaf,'M9 17H15V19.5Q12 23 9 19.5Z'],[plain,'M12 16V12L10 10M12 12L14 10M2 6L2.7 6.3M22 6L21.3 6.3']
  ],
  accountDataWorkbench: bars, ops: bars, accountDataDashboard: bars, pmPerformance: bars,
  copyWorkbench: pencil, styleLibrary: book, styleProjectWorkbench: folder, styleWriter: chat,
  nshCopyWorkbench: pencil, tools: [
    [sea,'M15 3Q9 4 10.2 10.6L3.5 16.5Q1.3 19 3.6 20.7Q5.4 22.2 7.3 20L13.5 13.5Q21.5 15 21 7L17.5 9 15 6.5Z'],
    [gold,'M4.9 18.6H5.2']
  ],
  imagegen: [
    [lilac,'M2.5 7Q2.5 4 5.5 4H18.5Q21.5 4 21.5 7V17Q21.5 20 18.5 20H5.5Q2.5 20 2.5 17Z'],
    [gold,'M6.5 9a2 2 0 1 1 4 0a2 2 0 1 1-4 0Z'],
    [leaf,'M2.5 17L8 13.5 11 16 16 10 21.5 15V17Q21.5 20 18 20H6Q2.5 20 2.5 17Z']
  ],
  material: folder, strategyProjects: folder, strategyProposals: book, projectDelivery: folder,
  posttools: [
    [sea,'M3 10H21V18Q21 21 18 21H6Q3 21 3 18Z'],
    [paper,'M3 10L2 6 20 2 21 6ZM7 5L10 8.4M14 3.5L17 6.8'],
    [gold,'M10 13L15 15.6 10 18Z']
  ],
  videopublish: [
    [leaf,'M2 11L21 3 16 21 9.5 14Z'],
    [paper,'M9.5 14L9 20 12.8 17M9.5 14L21 3']
  ],
  schedule: [...calendar,[plain,'M8 14H9M14 14H15M8 17H9M14 17H15']],
  signedSchedule: [...calendar,[plain, 'M8.5 15L11 17.5 16 12.5']],
  trafficPlan: [
    [rose,'M2.8 13A8.4 8.4 0 1 1 19.6 13A8.4 8.4 0 1 1 2.8 13Z'],
    [paper,'M7 13A4.2 4.2 0 1 1 15.4 13A4.2 4.2 0 1 1 7 13Z'],
    [leaf,'M11.2 13L17 7 17.5 4 20 2 20 5 22 5 20 7Z']
  ],
  styleGrossMargin: [
    [gold,'M4 6Q4 3 7 3H17Q20 3 20 6V18Q20 21 17 21H7Q4 21 4 18Z'],
    [paper,'M7.5 6.5H16.5V10H7.5ZM8 14H9M14 14H16M8 17.5H9M14 17.5H16']
  ],
  projectAgent: [
    [gold, 'M3 12Q3 7.5 7.5 7.5H16.5Q21 7.5 21 12V16Q21 20 17 20H7Q3 20 3 16ZM12 7V4'],
    [rose,'M10.5 3.2a1.5 1.5 0 1 1 3 0a1.5 1.5 0 1 1-3 0Z'],
    [plain, 'M8 12V13M16 12V13M10 15Q12 17.5 14 15']
  ],
  operationLogs: book, adminUsers: people, accountDataAccounts: people, feedback: chat, xgltDashboard: star, dailyhot: star,
  pmMonthlyReport: book, pmAssets: folder, pmDeptExpenses: book, workflow: bars, deliveryDashboard: folder
}
