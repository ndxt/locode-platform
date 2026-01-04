package net.locode.platform.dde.utils;

/**
 * @author zhf
 */
public class ConstantValue {
    //缓存单位  1:分 2:时 3:日  -1:不缓存
    public static final int MINUS_ONE=-1;
    public static final int ONE = 1;
    public static final int TWO = 2;
    public static final int THREE = 3;

    public static final String DATA_COPY ="1";

    public static final String MODEL_NAME = "modelName";
    public static final String ROOT_NODE_TAG = "__.";
    public static final String SPOT = ".";

    public static final String EDGE_START_NODE_TAG = "sourceNodeId";
    public static final String EDGE_END_NODE_TAG = "targetNodeId";

    public static final String DOUBLE_SPOT = "..";
    public static final String ELSE = "else";
    public static final String FALSE = "F";
    public static final String TRUE = "T";

    public static final String FILE_CONTENT = "fileContent";
    public static final String FILE_FOLDER_PATH = "folderPath";
    public static final String FILE_SIZE = "fileSize";
    public static final String FILE_NAME = "fileName";

    public static final String DATASET_SIZE = "__data_size";
    public static final String RUN_TYPE_NORMAL = "N";
    public static final String RUN_TYPE_DEBUG = "D";

    public static final String OPT_TYPE_START = "start";
    public static final String OPT_TYPE_CYCLE = "cycle";
    public static final String CYCLE_TYPE_RANGE = "range";
    public static final String CYCLE_TYPE_FOR_EACH = "forEach";
    public static final String CYCLE_TYPE_TRAVERSE_TREE = "traverseTree";
    public static final String OPT_TYPE_JUMP_OUT_CYCLE = "jumpCycle";

    public static final String CYCLE_JUMP_CONTINUE = "continue";
    public static final String CYCLE_JUMP_BREAK = "break";
    public static final String OPT_TYPE_FINISH_CYCLE = "finishCycle";
    public static final String OPT_TYPE_RETURN_RESULT = "results";
    public static final String OPT_TYPE_CALL_MODULE = "callModule";
    public static final String OPT_TYPE_BRANCH = "branch";


    //日志记录级别
    public static final int LOGLEVEL_TYPE_ERROR= 1; //ERROR
    public static final int LOGLEVEL_TYPE_INFO = 3; //INFO
    public static final int LOGLEVEL_TYPE_DEBUG= 7; //DEBUG
    // 1 1 1
    public static final int LOGLEVEL_CHECK_ERROR= 1; //ERROR
    public static final int LOGLEVEL_CHECK_INFO = 2; //INFO
    public static final int LOGLEVEL_CHECK_DEBUG= 4; //DEBUG

    //API任务类型
    public static final String TASK_TYPE_GET="G";
    public static final String TASK_TYPE_POST="P";
    public static final String TASK_TYPE_PUT="U";
    public static final String TASK_TYPE_DELETE="D";
    //消息触发
    public static final String TASK_TYPE_MSG="M";
    //定时任务
    public static final String TASK_TYPE_TIMER ="T";

    public static final String DATASET_JOIN_TYPE_INNER = "inner";// join
    public static final String DATASET_JOIN_TYPE_APPEND = "append";
    public static final String DATASET_JOIN_TYPE_LEFT = "leftJ";
    public static final String DATASET_JOIN_TYPE_RIGHT = "right";
    public static final String DATASET_JOIN_TYPE_OUTER = "outer";

    //可以2个都选，但是必须选择其中一个
    public static final String CHECK_RULE_RESULT_TAG = "__check_rule_result";
    public static final String CHECK_RULE_RESULT_MSG_TAG = "__check_rule_result_msg";

    public static final String REQUEST_BODY_TAG = "__request_body";
    public static final String REQUEST_FILE_TAG = "__request_file";
    public static final String REQUEST_PARAMS_TAG = "__request_params";
    public static final String REQUEST_URL_PARAMS_TAG = "__request_url_params";
    public static final String REQUEST_COOKIES_TAG = "__request_cookies";
    public static final String REQUEST_HEADERS_TAG = "__request_headers";
    //public static final String APPLICATION_INFO_TAG = "__application_info";
    public static final String SESSION_DATA_TAG = "__session_user";
    public static final String SESSION_LOGIN_INFO_TAG = "__session_login";
    public static final String MESSAGE_QUEUE_TAG = "__queue_message";
    public static final String MODULE_CALL_TAG = "__module_params";// REQUEST_PARAMS_TAG;//
    public static final String API_INFO_TAG = "__api_info";
    public static final String LAST_ERROR_TAG = "__last_error";

    public static final String LAST_RETURN_TAG = "__last_return";

    public static final String DOUBLE_UNDERLINE = "__";
    public static final String FILE_REQUEST_TYPE="file";
    public static final String JSON_REQUEST_TYPE="json";
    public static final String FORM_REQUEST_TYPE="form";
    public static final String MULTIPART_REQUEST_TYPE ="multipart";
    public static final String SOAP_REQUEST_TYPE="soap";

    public static final String HTTP_REQUEST_PREFIX="://";

}
