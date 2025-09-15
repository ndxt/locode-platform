package net.locode.platform.dicitionary;

import com.alibaba.fastjson2.JSONObject;
import com.codefans.training.framework.common.DataDictionary;
import com.codefans.training.framework.common.OptionItem;
import org.apache.commons.lang3.StringUtils;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

public abstract class ConstValueRepo {

    public static final String DATA_VALID_STATUS_TRUE = "T";
    public static final String DATA_VALID_STATUS_FLASE = "F";

    public static final int MAX_PRIVATE_COURSE_SUM_PRE_MONTH = 50;
    public static final int MAX_PRIVATE_CASE_SUM_PRE_MONTH = 500;
    public static final int MAX_SUB_CASE_PRE_CASE = 20;
    public static final String PLAN_ID_PUBLIC = "public";
    public static final String PLAN_ID_PRIVATE= "private";

    public static final String PLAN_TYPE_PROGRAM = "PRO";
    public static final String PLAN_TYPE_EXTEND = "EXT";
    public static final String PLAN_TYPE_ALL = "ALL";

    private static List<OptionItem> makePlanTypeDictionary(){
        return DataDictionary.createDictionary()
                .append("主干课程", PLAN_TYPE_PROGRAM)
                .append("拓展课程", PLAN_TYPE_EXTEND)
                .toOptionList();
    }

    public static final String PLAN_STATUS_PUBLISHED = "P";
    public static final String PLAN_STATUS_IN_EDIT = "N";

    private static List<OptionItem> makePlanStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("已发布", PLAN_STATUS_PUBLISHED)
                .append("编辑中", PLAN_STATUS_IN_EDIT)
                .toOptionList();
    }

    public static final String COURSE_TYPE_QUIZ = "Q";
    public static final String COURSE_TYPE_TRAINING = "T";
    public static final String COURSE_TYPE_RACE = "R"; // 比赛

    private static List<OptionItem> makeCourseTypeDictionary(){
        return DataDictionary.createDictionary()
                .append("测试", COURSE_TYPE_QUIZ)
                .append("训练", COURSE_TYPE_TRAINING)
                .toOptionList();
    }

    public static final String COURSE_STATUS_PUBLISHED = "P";
    public static final String COURSE_STATUS_IN_EDIT = "N";

    private static List<OptionItem> makeCourseStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("已发布", COURSE_STATUS_PUBLISHED)
                .append("编辑中", COURSE_STATUS_IN_EDIT)
                .toOptionList();
    }

    public static final String USER_TYPE_NORMAL = "U";
    public static final String USER_TYPE_MANAGER = "M";
    public static final String USER_TYPE_OPERATOR = "O";
    public static final String USER_TYPE_PROFESSOR = "P";
    public static final String USER_TYPE_COACH = "C";
    public static final String USER_TYPE_ANY = "A";
    public static final String USER_TYPE_VIP = "V";

    private static List<OptionItem> makeUserTypeDictionary(){
        return DataDictionary.createDictionary()
                .append("学员", USER_TYPE_NORMAL)
                .append("专家", USER_TYPE_PROFESSOR) // 出题目人员
                .append("教练", USER_TYPE_COACH)   // 私教，带学生的人员，暂未使用
                .append("运维", USER_TYPE_OPERATOR)  // 运行维护人员
                .append("管理员", USER_TYPE_MANAGER)
                .toOptionList();
    }

    public static final String CASE_TYPE_READ = "R";
    public static final String CASE_TYPE_PROGRAM = "P";
    public static final String CASE_TYPE_SELECT = "S";
    public static final String CASE_TYPE_MULTI_SELECT = "M";
    public static final String CASE_TYPE_JUDGE = "J";
    public static final String CASE_TYPE_COMPOUND = "C";
    public static final String CASE_TYPE_PRINT = "T";
    public static final String CASE_TYPE_BLANK = "B";

    private static List<OptionItem> makeCaseTypeDictionary(){
        return DataDictionary.createDictionary()
                .append("阅读题", CASE_TYPE_READ)
                .append("编程题", CASE_TYPE_PROGRAM)
                .append("判断题", CASE_TYPE_JUDGE)
                .append("单选题", CASE_TYPE_SELECT)
                .append("多选题", CASE_TYPE_MULTI_SELECT)
                .append("复合题", CASE_TYPE_COMPOUND)
                .append("打字训练", CASE_TYPE_PRINT)
                .toOptionList();
    }

    public static final String CASE_CATALOG_COURSE = "C";
    public static final String CASE_CATALOG_SUB_CASE = "S";
    public static final String CASE_CATALOG_USER_CREATE = "U";

    private static List<OptionItem> makeCaseCatalogDictionary(){
        return DataDictionary.createDictionary()
                .append("课件题目", CASE_CATALOG_COURSE)
                .append("子题目", CASE_CATALOG_SUB_CASE)
                .append("私有题目", CASE_CATALOG_USER_CREATE)
                .toOptionList();
    }

    // (title = "比对方式，eq：相等， in: 包含， re：正则表达式， js：javascript , cp C++程序")
    public static final String CASE_COMPARISON_MODE_EQUAL = "eq";
    public static final String CASE_COMPARISON_MODE_IN = "in";
    public static final String CASE_COMPARISON_MODE_REGEX = "re";
    public static final String CASE_COMPARISON_MODE_JAVASCRIPT = "js";
    public static final String CASE_COMPARISON_MODE_CPP = "cp";

    private static List<OptionItem> makeCaseComparisonModeDictionary(){
        return DataDictionary.createDictionary()
                .append("相等", CASE_COMPARISON_MODE_EQUAL)
                .append("包含(###---)", CASE_COMPARISON_MODE_IN)
                .append("正则匹配", CASE_COMPARISON_MODE_REGEX)
                .append("JS代码判断", CASE_COMPARISON_MODE_JAVASCRIPT)
                .append("C++代码判断", CASE_COMPARISON_MODE_CPP)
                .toOptionList();
    }

    public static final String CASE_STATUS_PRIVATE = "S";
    public static final String CASE_STATUS_PUBLISHED = "P";
    public static final String CASE_STATUS_APPLY = "A";
    public static final String CASE_STATUS_REJECT = "R";

    private static List<OptionItem> makeCaseStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("私有题目", CASE_STATUS_PRIVATE)
                .append("申请公开", CASE_STATUS_APPLY)
                .append("已公开", CASE_STATUS_PUBLISHED)
                .append("申请被驳回", CASE_STATUS_REJECT)
                .toOptionList();
    }

    public static final String ADD_PLAN_TYPE_AUTO = "A";
    public static final String ADD_PLAN_TYPE_USER = "U";
    private static List<OptionItem> makeAddPlanTypeDictionary(){
        return DataDictionary.createDictionary()
                .append("系统自动创建", ADD_PLAN_TYPE_AUTO)
                .append("用户自行加入", ADD_PLAN_TYPE_USER)
                .toOptionList();
    }

    public static final String STUDY_STATUS_ACTIVITY = "A";
    public static final String STUDY_STATUS_COMPLETED = "C";
    public static final String STUDY_STATUS_PERFECT = "P";
    public static final String STUDY_STATUS_EXCELLENT = "E";
    public static final String STUDY_STATUS_SKIP = "S";
    public static final String STUDY_STATUS_REOPEN = "R";

    private static List<OptionItem> makeStudyStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("学习中", STUDY_STATUS_ACTIVITY)
                .append("已完成", STUDY_STATUS_COMPLETED)
                .append("满分", STUDY_STATUS_PERFECT)
                .append("杰出", STUDY_STATUS_EXCELLENT)
                .append("跳过", STUDY_STATUS_SKIP)
                .append("重新评测", STUDY_STATUS_REOPEN)
                .toOptionList();
    }

    public static final int MAX_PROGRAM_PRE_CASE = 5;
    /**
     * Accepted（AC）：选手程序被接受。
     * Compile Error（CE）：选手程序无法正常编译。
     * Wrong Answer（WA）：选手程序正常结束，但是选手程序的输出与测试点输出不符。
     * Presentation Error（PE）：选手程序正常结束，但是格式不符合要求6。
     * Runtime Error（RE）：选手程序非正常结束（选手程序结束时的返回值不为零）。
     * Time Limit Exceeded（TLE）：选手程序运行的时间超过了给定的时间限制。
     * Memory Limit Exceeded（MLE）：选手程序占用的最大空间超过了给定的空间限制。
     * Output Limit Exceeded（OLE）：选手程序输出的内容的量超过了最大限制。
     */
    public static final String PROGRAM_STATUS_NOT_COMMIT = "N";
    public static final String PROGRAM_STATUS_ACCEPTED = "AC";
    public static final String PROGRAM_STATUS_COMPILE_ERROR = "CE";
    public static final String PROGRAM_STATUS_WRONG_ANSWER = "WA";
    public static final String PROGRAM_STATUS_PART_WRONG = "PW";
    public static final String PROGRAM_STATUS_PRESENTATION_ERROR = "PE";
    public static final String PROGRAM_STATUS_RUNTIME_ERROR = "RE";
    public static final String PROGRAM_STATUS_TIME_LIMIT_EXCEEDED = "TLE";
    public static final String PROGRAM_STATUS_MEMORY_LIMIT_EXCEEDED = "MLE";
    public static final String PROGRAM_STATUS_OUTPUT_LIMIT_EXCEEDED = "OLE";
    //N  编辑中 CE 编译未通过 TLE 超时, MLE 超内存,  WA 编译通过 AC 满分通过
    private static List<OptionItem> makeProgramStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("编辑中", PROGRAM_STATUS_NOT_COMMIT)
                .append("AC通过", PROGRAM_STATUS_ACCEPTED)
                .append("CE编译错误", PROGRAM_STATUS_COMPILE_ERROR)
                .append("WA答案错误", PROGRAM_STATUS_WRONG_ANSWER)
                .append("PW答案部分错误", PROGRAM_STATUS_PART_WRONG)
                .append("PE格式不符合要求", PROGRAM_STATUS_PRESENTATION_ERROR)
                .append("RE程序非正常结束", PROGRAM_STATUS_RUNTIME_ERROR)
                .append("TLE超过时间限制", PROGRAM_STATUS_TIME_LIMIT_EXCEEDED)
                .append("MLE超过空间限制", PROGRAM_STATUS_MEMORY_LIMIT_EXCEEDED)
                .append("OLE输出内容超过最大限制", PROGRAM_STATUS_OUTPUT_LIMIT_EXCEEDED)
                .toOptionList();
    }

    public static final String EXPERIENCE_TYPE_COURSE = "S";
    public static final String EXPERIENCE_TYPE_CASE = "C";

    public static final int MAX_EXPERIENCE_PRE_CASE = 5;
    private static List<OptionItem> makeExperienceTypeDictionary(){
        return DataDictionary.createDictionary()
                .append("课件心得", EXPERIENCE_TYPE_COURSE)
                .append("题目心得", EXPERIENCE_TYPE_CASE)
                .toOptionList();
    }
    public static final String EXPERIENCE_STATUS_PRIVATE = "S";
    public static final String EXPERIENCE_STATUS_WITHDRAW = "D";
    public static final String EXPERIENCE_STATUS_APPLY = "A";
    public static final String EXPERIENCE_STATUS_PUBLIC = "P";
    public static final String EXPERIENCE_STATUS_REJECT = "R";

    private static List<OptionItem> makeExperienceStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("私有", EXPERIENCE_STATUS_PRIVATE)
                .append("申请公开中", EXPERIENCE_STATUS_APPLY)
                .append("公开", EXPERIENCE_STATUS_PUBLIC)
                .append("申请被驳回", EXPERIENCE_STATUS_REJECT)
                .append("已撤回申请", EXPERIENCE_STATUS_WITHDRAW)
                .toOptionList();
    }

    public static final String FEEDBACK_TYPE_SYSTEM = "S";
    public static final String FEEDBACK_TYPE_COURSE = "C";
    public static final String FEEDBACK_TYPE_PROGRAM = "P";
    public static final String FEEDBACK_TYPE_NOTIFY = "N";
    public static final String FEEDBACK_TYPE_ORDER = "O";
    public static final String FEEDBACK_TYPE_REPLY = "R";
    public static final String FEEDBACK_TYPE_AUDIT_EXPERIENCE = "E";
    public static final String FEEDBACK_TYPE_AUDIT_PROGRAM = "G";

    private static List<OptionItem> makeFeedbackTypeDictionary(){
        return DataDictionary.createDictionary()
                .append("对系统的反馈", FEEDBACK_TYPE_SYSTEM)
                .append("对课件的反馈", FEEDBACK_TYPE_COURSE)
                .append("对题目的反馈", FEEDBACK_TYPE_PROGRAM)
                .append("对通知的反馈", FEEDBACK_TYPE_NOTIFY)
                .append("对订单的反馈", FEEDBACK_TYPE_ORDER)
                .append("反馈回复", FEEDBACK_TYPE_REPLY)
                .append("心得审核", FEEDBACK_TYPE_AUDIT_EXPERIENCE)
                .append("编程题审核", FEEDBACK_TYPE_AUDIT_PROGRAM)
                .toOptionList();
    }

    public static final String FEEDBACK_STATUS_UNREAD = "U";
    public static final String FEEDBACK_STATUS_REPLY = "R";
    //public static final String FEEDBACK_STATUS_NO_NEED_REPLY = "N";
    public static final String FEEDBACK_STATUS_CLOSED = "C";

    private static List<OptionItem> makeFeedbackStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("未回复/未读", FEEDBACK_STATUS_UNREAD)
                .append("已回复/已读", FEEDBACK_STATUS_REPLY)
                //.append("无需回复", FEEDBACK_STATUS_NO_NEED_REPLY)
                .append("已关闭", FEEDBACK_STATUS_CLOSED)
                .toOptionList();
    }

    public static final String NOTIFY_TYPE_NOTICE = "N";
    public static final String NOTIFY_TYPE_IMPORTANT = "I";
    public static final String NOTIFY_TYPE_URGENT = "U";
    public static final String NOTIFY_TYPE_OPT = "O"; // 业务通知

    private static List<OptionItem> makeNotifyTypeDictionary(){
        OptionItem item = new OptionItem();
        item.setValue(NOTIFY_TYPE_OPT);
        item.setLabel("业务通知");
        item.setDisabled(true);
        return DataDictionary.createDictionary()
                .append("一般通知", NOTIFY_TYPE_NOTICE)
                .append("重要通知", NOTIFY_TYPE_IMPORTANT)
                .append("紧急通知", NOTIFY_TYPE_URGENT)
                .append(item)
                .toOptionList();
    }
    public static final String NOTIFY_STATUS_DRAFT = "D";
    public static final String NOTIFY_STATUS_FORMAL = "F";
    private static List<OptionItem> makeNotifyStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("草稿", NOTIFY_STATUS_DRAFT)
                .append("正式", NOTIFY_STATUS_FORMAL)
                .toOptionList();
    }

    private static List<OptionItem> makeTagList(){
        return DataDictionary.createDictionary()
                .append("教程", "教程")
                .append("测试", "测试")
                .append("入门", "入门")
                .append("基础", "基础")
                .append("普及", "普及")
                .append("提高", "提高")
                .append("困难", "困难")
                .append("枚举", "枚举")
                .append("模拟", "模拟")
                .append("递归", "递归")
                .append("递推", "递推")
                .append("高精度", "高精度")
                .append("分治", "分治")
                .append("贪心", "贪心")
                .append("回溯", "回溯")
                .append("搜索", "搜索")
                .append("动态规划", "动态规划")
                .append("线性回归", "线性回归")
                .append("数论", "数论")
                .append("统计", "统计")
                .append("概率", "概率")
                .append("组合数学", "组合数学")
                .append("树", "树")
                .append("图论", "图论")
                .append("数据结构", "数据结构")
                .append("GESP", "GESP")
                .append("CSP", "CSP")
                .append("NOIP", "NOIP")
                .append("NOI", "NOI")
                .append("IOI", "IOI")
                .toOptionList();
    }

    public static final String TRANS_STATUS_CREATE = "N";
    public static final String TRANS_STATUS_PENDING = "P";
    public static final String TRANS_STATUS_SUCCESS = "S";
    public static final String TRANS_STATUS_CLOSED = "C";
    private static List<OptionItem> makeTransStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("待支付", TRANS_STATUS_CREATE)
                .append("支付中", TRANS_STATUS_PENDING)
                .append("已支付", TRANS_STATUS_SUCCESS)
                .append("已关闭", TRANS_STATUS_CLOSED)
                .toOptionList();
    }

    //N 正常  R 被教练拒绝  A 待教练审核  E 用户自己退出  D 被教练删除
    public static final String MEMBER_STATUS_NORMAL = "N";
    public static final String MEMBER_STATUS_REJECT = "R";
    public static final String MEMBER_STATUS_APPLY = "A";
    public static final String MEMBER_STATUS_EXIT = "E";
    public static final String MEMBER_STATUS_DELETE = "D";
    private static List<OptionItem> makeMemberStatusDictionary(){
        return DataDictionary.createDictionary()
                .append("正式成员", MEMBER_STATUS_NORMAL)
                .append("被教练拒绝", MEMBER_STATUS_REJECT)
                .append("待教练审核", MEMBER_STATUS_APPLY)
                .append("用户退出", MEMBER_STATUS_EXIT)
                .append("教练删除", MEMBER_STATUS_DELETE)
                .toOptionList();
    }

    private static List<OptionItem> makeDocumentTypeDictionary(){
        return DataDictionary.createDictionary()
                .append("用户协议", "agreement")
                .append("使用手册", "manual")
                .append("常见问题Q&A", "QandA")
                .append("大事记", "memorabilia")
                .append("关于平台", "copyright")
                .toOptionList();
    }

    private static Map<String, List<OptionItem>> dataDictionaries;

    public static List<OptionItem> fetchDictionary(String catalog){
        return dataDictionaries.get(catalog);
    }

    public static Map<String, String> fetchDictionaryMap(String catalog){
        return DataDictionary.optionsToMap(dataDictionaries.get(catalog));
    }

    public static String mapValue(String catalog, String dataCode){
        List<OptionItem> optionItems = dataDictionaries.get(catalog);
        if(optionItems == null){
            return dataCode;
        }
        for(OptionItem optionItem : optionItems){
            if(StringUtils.equals(optionItem.getValue(),dataCode)){
                return optionItem.getLabel();
            }
        }
        return dataCode;
    }

    public static void createRepo(){
        dataDictionaries = new HashMap<>();
        dataDictionaries.put("planType", makePlanTypeDictionary());
        dataDictionaries.put("planStatus", makePlanStatusDictionary());
        dataDictionaries.put("courseType", makeCourseTypeDictionary());
        dataDictionaries.put("courseStatus", makeCourseStatusDictionary());
        dataDictionaries.put("userType", makeUserTypeDictionary());
        dataDictionaries.put("caseType", makeCaseTypeDictionary());
        dataDictionaries.put("caseCatalog", makeCaseCatalogDictionary());
        dataDictionaries.put("caseStatus", makeCaseStatusDictionary());
        dataDictionaries.put("comparisonMode", makeCaseComparisonModeDictionary());
        dataDictionaries.put("studyStatus", makeStudyStatusDictionary());
        dataDictionaries.put("programStatus", makeProgramStatusDictionary());
        dataDictionaries.put("experienceType", makeExperienceTypeDictionary());
        dataDictionaries.put("experienceStatus", makeExperienceStatusDictionary());
        dataDictionaries.put("feedbackType", makeFeedbackTypeDictionary());
        dataDictionaries.put("feedbackStatus", makeFeedbackStatusDictionary());
        dataDictionaries.put("notifyType", makeNotifyTypeDictionary());
        dataDictionaries.put("notifyStatus", makeNotifyStatusDictionary());
        dataDictionaries.put("tagList", makeTagList());
        dataDictionaries.put("transStatus", makeTransStatusDictionary());
        dataDictionaries.put("memberStatus", makeMemberStatusDictionary());
        dataDictionaries.put("documentType", makeDocumentTypeDictionary());

        dataDictionaries.put("catalog", DataDictionary.createDictionary()
            .append("课程类别", "planType")
            .append("课程状态", "planStatus")
            .append("课件类别", "courseType")
            .append("课件状态", "courseStatus")
            .append("用户类别", "userType")
            .append("题目类型", "caseType")
            .append("题目分类", "caseCatalog")
            .append("题目状态", "caseStatus")
            .append("比对方式", "comparisonMode")
            .append("学习完成状态", "studyStatus")
            .append("程序状态", "programStatus")
            .append("心得类型", "experienceType")
            .append("心得状态", "experienceStatus")
            .append("反馈类型", "feedbackType")
            .append("反馈状态", "feedbackStatus")
            .append("通知类型", "notifyType")
            .append("通知状态", "notifyStatus")
            .append("标签列表", "tagList")
            .append( "销售状态", "sellStatus")
            .append( "团队成员状态", "memberStatus")
            .append( "文档类别", "documentType")
            .toOptionList());
    }

    public static JSONObject cacheDictionary(){
        return JSONObject.from(dataDictionaries);
    }
}

