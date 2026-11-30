/**
 * 产业描述来自各地公开规划。pathways 是专业到岗位的示例，
 * 展示前需要用该省选科目录核对专业条目。
 */
export const PROVINCE_INDUSTRIES = {
  JS: [
    {
      name: '集成电路',
      source: { title: '江苏省政府：无锡集成电路产业链', url: 'https://www.js.gov.cn/art/2024/6/21/art_46548_297.html' },
      pathways: [
        { major: '微电子科学与工程', job: '芯片制造工艺、封装测试' },
        { major: '会计学', job: '半导体企业的成本核算、财务分析' },
      ],
    },
    {
      name: '新型电力装备',
      source: { title: '江苏省政府：南京智能电网产业集群', url: 'https://www.js.gov.cn/art/2024/6/21/art_46548_297.html' },
      pathways: [
        { major: '电气工程及其自动化', job: '电力设备测试、继电保护调试' },
        { major: '工商管理', job: '电力设备企业的项目运营、采购管理' },
      ],
    },
    {
      name: '生物医药',
      source: { title: '江苏省政府：生物医药产业三年行动计划', url: 'https://www.js.gov.cn/art/2026/8/27/art_60095_11821149.html' },
      pathways: [
        { major: '药学', job: '药品质量检验、注册事务' },
        { major: '法学', job: '医药企业的合同审查与合规' },
      ],
    },
  ],
  HB: [
    {
      name: '光电子信息',
      source: { title: '湖北省新型工业化“十五五”规划', url: 'https://jxt.hubei.gov.cn/bmdt/rdjj/202610/t20261003_6026908.shtml' },
      pathways: [
        { major: '光电信息科学与工程', job: '光学器件测试、光通信产品工程' },
        { major: '会计学', job: '光电子企业的成本核算、财务分析' },
      ],
    },
    {
      name: '新能源汽车',
      source: { title: '湖北省新型工业化“十五五”规划', url: 'https://jxt.hubei.gov.cn/bmdt/rdjj/202610/t20261003_6026908.shtml' },
      pathways: [
        { major: '车辆工程', job: '整车试验、底盘工程' },
        { major: '物流管理', job: '汽车零部件供应链与仓配管理' },
      ],
    },
    {
      name: '生命健康',
      source: { title: '湖北省新型工业化“十五五”规划', url: 'https://jxt.hubei.gov.cn/bmdt/rdjj/202610/t20261003_6026908.shtml' },
      pathways: [
        { major: '药学', job: '药品质量控制、注册事务' },
        { major: '法学', job: '医药企业的合同审查与合规' },
      ],
    },
  ],
  HA: [
    {
      name: '电子信息制造',
      source: { title: '河南省政府：先进制造业集群材料', url: 'https://xcoss.henan.gov.cn/typtfile/20251110/4e8b705869294d919ba456730b45a25f.pdf' },
      pathways: [
        { major: '电子信息工程', job: '电子产品测试、制造工程' },
        { major: '国际经济与贸易', job: '电子产品出口与外贸跟单' },
      ],
    },
    {
      name: '新能源汽车',
      source: { title: '河南省“十五五”规划纲要', url: 'https://xcoss.henan.gov.cn/typtfile/20260917/0ff4372ed5264857ade67e47e931aaf4.pdf' },
      pathways: [
        { major: '车辆工程', job: '整车测试、车辆制造工程' },
        { major: '物流管理', job: '汽车零部件物流、供应链计划' },
      ],
    },
    {
      name: '现代农机装备',
      source: { title: '河南省“十五五”规划纲要', url: 'https://xcoss.henan.gov.cn/typtfile/20260917/0ff4372ed5264857ade67e47e931aaf4.pdf' },
      pathways: [
        { major: '机械设计制造及其自动化', job: '农机产品设计、生产工艺' },
        { major: '会计学', job: '农机制造企业的成本核算、财务分析' },
      ],
    },
  ],
  HE: [
    {
      name: '生物医药',
      source: { title: '河北省战略性新兴产业融合集群政策解读', url: 'https://www.xiongan.gov.cn/2023-05/01/c_1212173134.htm' },
      pathways: [
        { major: '药学', job: '药品质量检验、生产质量管理' },
        { major: '法学', job: '制药企业合同审查、知识产权事务' },
      ],
    },
    {
      name: '轨道交通装备',
      source: { title: '河北省战略性新兴产业融合集群政策解读', url: 'https://www.xiongan.gov.cn/2023-05/01/c_1212173134.htm' },
      pathways: [
        { major: '车辆工程', job: '轨道车辆设计、车辆试验' },
        { major: '物流管理', job: '轨道装备企业的零部件采购与物流' },
      ],
    },
    {
      name: '汽车制造',
      source: { title: '河北省产业转型升级试验区规划', url: 'https://www.lf.gov.cn/Item/116477.aspx' },
      pathways: [
        { major: '自动化', job: '汽车产线调试、设备控制' },
        { major: '工商管理', job: '汽车企业的渠道运营、采购管理' },
      ],
    },
  ],
  HN: [
    {
      name: '工程机械',
      source: { title: '湖南省推进新型工业化和制造强省建设“十五五”规划', url: 'https://www.hunan.gov.cn/topic/155gh/ghwj1/202606/t20260608_34065836.html' },
      pathways: [
        { major: '机械设计制造及其自动化', job: '工程机械设计、制造工艺' },
        { major: '国际经济与贸易', job: '工程机械出口、海外市场商务' },
      ],
    },
    {
      name: '轨道交通装备',
      source: { title: '湖南省推进新型工业化和制造强省建设“十五五”规划', url: 'https://www.hunan.gov.cn/topic/155gh/ghwj1/202606/t20260608_34065836.html' },
      pathways: [
        { major: '电气工程及其自动化', job: '轨道车辆电气测试、牵引系统调试' },
        { major: '物流管理', job: '轨道装备企业的供应链与物流管理' },
      ],
    },
    {
      name: '新能源汽车',
      source: { title: '湖南省现代化产业体系建设实施方案', url: 'https://www.hunan.gov.cn/topic/cjz/cjzzcwj/cjzsjzc/202312/t20231229_32621524.html' },
      pathways: [
        { major: '车辆工程', job: '整车试验、汽车制造工程' },
        { major: '会计学', job: '汽车企业的成本核算、财务分析' },
      ],
    },
  ],
  LN: [
    {
      name: '装备制造',
      source: { title: '辽宁省“十五五”海洋经济发展规划', url: 'https://www.ln.gov.cn/web/zwgkx/zfxxgk1/zc/xzgfxwj/szf/szfwj/2026071515422042261/index.shtml' },
      pathways: [
        { major: '自动化', job: '装备制造企业的产线控制与设备调试' },
        { major: '会计学', job: '装备制造企业的成本核算、财务分析' },
      ],
    },
    {
      name: '工业软件',
      source: { title: '辽宁省“十五五”服务业发展规划', url: 'https://www.ln.gov.cn/web/zwgkx/zfwj/szfbgtwj/2026n/2026111216243141103/index.shtml' },
      pathways: [
        { major: '软件工程', job: '工业软件开发、软件测试' },
        { major: '工商管理', job: '工业软件企业的商务与项目运营' },
      ],
    },
    {
      name: '港航物流',
      source: { title: '辽宁省“十五五”服务业发展规划', url: 'https://www.ln.gov.cn/web/zwgkx/zfwj/szfbgtwj/2026n/2026111216243141103/index.shtml' },
      pathways: [
        { major: '法学', job: '航运企业的合同审查、海事法务' },
        { major: '物流管理', job: '港航企业的物流运营、供应链管理' },
      ],
    },
  ],
};


export const PROVINCE_INDUSTRY_ANALYSIS = {
  JS: '如果想留在江苏，可以先看自己想做哪一类工作。无锡的集成电路产业从芯片设计延伸到制造和封测，电子类专业可关注工艺和测试。南京的新型电力装备更贴近电气与设备调试，苏州、泰州的生物医药则可往药品质量管理等方向看。产业链上的企业也有成本核算、采购和合规岗位，财会和管理是另一条进入这些行业的路径。',
  HB: '在湖北，武汉光谷的光通信与武汉、襄阳、十堰的汽车产业，对应的是两类不同的工作。喜欢做实验和调试，可以看光器件测试或整车试验。喜欢协调生产与供应，可关注汽车配套企业的采购和物流。想走医药路线，则可以沿武汉研发、荆州医药化工、宜昌医疗器械的产业分工了解岗位。',
  HA: '河南的制造业机会可以从郑州和洛阳两条线看。郑州航空港的电子信息与新能源汽车制造，既有测试、生产工程等技术岗位，也有零部件物流和出口业务。洛阳的农机装备更贴近机械设计、制造工艺。选专业时，可以先想清自己更喜欢做产品、跟生产，还是做运输和贸易。',
  HE: '在河北，去石家庄做生物医药和去唐山做轨道装备，所学专业和日常工作差别很大。药学可以关注药品质量检验，车辆工程可看轨道车辆试验。保定的汽车产业还有产线调试、采购和渠道运营等方向。如果更擅长组织协调，可以沿供应链和商务岗位了解这些行业。',
  HN: '想留在湖南做制造业，长沙工程机械、株洲轨道装备和长沙、湘潭的汽车产业，可以按工作内容来选。想参与整机设计和生产，可看机械、车辆。想做电气测试或牵引系统调试，可看株洲的轨道装备。工程机械出口和零部件供应链也需要懂贸易、物流的人。',
  LN: '想留在辽宁，可以把大连的船舶与海工装备、沈阳和大连的工业软件、大连港和营口港的物流业务连起来看。装备企业需要做产线控制和设备调试的人，工业软件公司需要开发和测试，也需要懂项目交付和商务的人。港航这条线除了做运输和供应链，还可以从航运合同、企业合规等工作切入。',
};
