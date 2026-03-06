package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.certification.UserPowerInfo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpContentType;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.dto.VerifyCodeDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.CodeVerifyManager;
import net.locode.platform.system.service.UserAuthManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.awt.image.RenderedImage;
import java.util.Date;
import java.util.Random;
import java.util.Set;

/**
 * @author codefan@sina.com
 * 用户认证接口，和用户session数据获取接口
 */
@Tag(name = "登录、权限、安全控制等接口", description = "框架中用户权限相关的接口，用户登录接口，第三方认证接口，安全接口")
@Controller
@RequestMapping("/sys/auth")
public class AuthController extends BaseController {

    @Autowired
    protected UserAuthManager userAuthManager;

    @Autowired
    protected CodeVerifyManager codeVerifyManager;
    /**
     * 获取验证码
     *
     * @param request  request
     * @param response response
     * @return RenderedImage
     */
    @Operation(summary = "获取验证码", description = "获取验证码")
    @RequestMapping(value = "/captcha", method = RequestMethod.GET)
    @WrapUpResponseBody(contentType = WrapUpContentType.IMAGE)
    public RenderedImage captchaImage(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-cache");
        String sType = request.getParameter("imageType");
        request.getSession().setAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT, false);
        if("formula".equals(sType)){
            Random random = new Random();
            int a = random.nextInt(100);
            int b = random.nextInt(100);
            boolean c = (random.nextInt(100) % 2) == 1;
            String code, value;
            if(c){
                if(a<b){
                    int d=a;
                    a=b;
                    b=d;
                }
                code = String.valueOf(a) + "-" + String.valueOf(b);
                value = String.valueOf(a-b);
            } else {
                code = String.valueOf(a) + "+" + String.valueOf(b);
                value = String.valueOf(a+b);
            }
            request.getSession().setAttribute(
                    CaptchaImageUtil.SESSIONCHECKCODE, value);
            return CaptchaImageUtil.generateCaptchaImage(code);
        } else {
            String checkCode = CaptchaImageUtil.getRandomString();
            request.getSession().setAttribute(
                    CaptchaImageUtil.SESSIONCHECKCODE, checkCode);
            return CaptchaImageUtil.generateCaptchaImage(checkCode);
        }
    }

    @Operation(summary = "校验验证码", description = "异步校验验证码，系统同时支持异步和同步校验验证码")
    @PostMapping(value = "/checkCaptcha")
    @WrapUpResponseBody
    public ResponseData checkCaptchaImage(@RequestBody String checkcode, HttpServletRequest request) {
        String sessionCode = StringBaseOpt.objectToString(
                request.getSession().getAttribute(
                        CaptchaImageUtil.SESSIONCHECKCODE));
        Boolean checkResult = CaptchaImageUtil.checkcodeMatch(sessionCode, checkcode);

        //清除临时验证码，避免多次重复验证
        request.getSession().setAttribute(
                CaptchaImageUtil.SESSIONCHECKCODE, CaptchaImageUtil.getRandomString(6));

        request.getSession().setAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT,
                checkResult);
        return ResponseData.makeResponseData(checkResult);
    }

    @Operation(summary = "针对移动端的滑动验证",
            description = "针对移动端的滑动验证")
    @RequestMapping(value = "/beginSlide", method = RequestMethod.POST)
    @Parameter( name = "dateEnc", description = "加密格式的时间", required = true )
    @WrapUpResponseBody
    public String beginSlide(HttpServletRequest request, HttpServletResponse response,
                             @RequestBody String dateEnc) {
        response.setHeader("Cache-Control", "no-cache");
        response.setHeader(ConstValueRepo.SESSION_ID_TOKEN, request.getSession().getId());
        Date submitTime = DatetimeOpt.castObjectToDate(SecurityOptUtils.decodeSecurityString(dateEnc));
        if(submitTime != null && DateTimeSpan.calcDateTimeSpanAsAbs(submitTime, DatetimeOpt.currentUtilDate())
                .compareTo( DateTimeSpan.MINUTE_MILLISECONDS * 5) < 0){
            String randomStr =  UuidOpt.randomString(12);

            request.getSession().setAttribute(
                    ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT, false);
            request.getSession().setAttribute(
                    CaptchaImageUtil.SESSIONCHECKCODE, randomStr);
            return randomStr;
        }
        throw new ObjectException(611, getI18nMessage("error.611.bad_slide_time", request));
    }
    /**
     * 这个方法是个内部通讯的客户端程序使用的，客户端程序通过用户代码（注意不是用户名）和密码登录，这个密码建议随机生成
     *
     * @param request request
     * @return ResponseData
     */
    @Operation(summary = "用户登录", description = "输入登录名、手机号或者邮箱 和 密码登录")
    @RequestMapping(value = "/login", method = RequestMethod.POST)
    @WrapUpResponseBody
    public JSONObject login(@RequestBody LoginDto loginInfo, HttpServletRequest request) {
        boolean ajaxCheckResult = BooleanBaseOpt.castObjectToBoolean(
                request.getSession().getAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT), false);
        if(! ajaxCheckResult) {
            String sessionCheckCode = StringBaseOpt.castObjectToString(
                    request.getSession().getAttribute(CaptchaImageUtil.SESSIONCHECKCODE));
            request.getSession().removeAttribute(CaptchaImageUtil.SESSIONCHECKCODE);
            if (!CaptchaImageUtil.checkcodeMatch(sessionCheckCode, loginInfo.getCheckCode())) {
                throw new ObjectException(701, getI18nMessage("error.701.invalid_check_code", request));
            }
        } else {
            request.getSession().setAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT, false);
        }
        // 记录日志 - 登录
        loginInfo.setUsername(SecurityOptUtils.decodeSecurityString(loginInfo.getUsername()));
        loginInfo.setPassword(SecurityOptUtils.decodeSecurityString(loginInfo.getPassword()));
        UserInfo userInfo = userAuthManager.userLogin(loginInfo, request);
        return userInfo.toJsonWithoutSensitive();
    }

    @Operation(summary = "移动设备自动登录", description = "根据token自动登录")
    @RequestMapping(value = "/autoLogin", method = RequestMethod.POST)
    @WrapUpResponseBody
    public JSONObject autoLogin(@RequestBody LoginDto loginInfo, HttpServletRequest request) {
        UserInfo userInfo = userAuthManager.userAutoLogin(loginInfo, request);
        return userInfo.toJsonWithoutSensitive();
    }

    /**
     * 这个方法是个内部通讯的客户端程序使用的，客户端程序通过用户代码（注意不是用户名）和密码登录，这个密码建议随机生成
     * @param request request
     */
    @Operation(summary = "用户登出", description = "用户登出、返回到首页")
    @RequestMapping(value = "/logout", method = RequestMethod.POST)
    @WrapUpResponseBody
    public void logout(HttpServletRequest request) {
        LoginInfo loginInfo = SessionDataUtils.getSessionLoginInfo(request);
        if(loginInfo != null) {
            userAuthManager.userLogout(loginInfo);
        }
        SessionDataUtils.clearSessionData(request);
    }

    // 这个需要迁移到 环境接口中
    @Operation(summary="系统心跳, keep alive", description="系统心跳，有回复说明系统没有死机")
    @RequestMapping(value ="/heartbeat",method = RequestMethod.GET)
    @WrapUpResponseBody
    public ResponseData heartbeat() {
        return ResponseData.makeErrorMessage(0,"Heartbeat is OK!");
    }

    //-----------------------------以下为登录用户session中信息----------------------------------------------------------
    @Operation(summary = "获取当前用户信息", description = "session中的用户信息")
    @RequestMapping(value = "/currentUser", method = RequestMethod.GET)
    @WrapUpResponseBody
    public JSONObject currentSessionUser(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return userInfo.toJsonWithoutSensitive();
    }

    @Operation(summary = "获取当前用户登录信息", description = "session中的用户登录信息")
    @RequestMapping(value = "/loginInfo", method = RequestMethod.GET)
    @WrapUpResponseBody
    @CertificateFilter
    public LoginInfo currentSessionLoginInfo(HttpServletRequest request) {
        return SessionDataUtils.getSessionLoginInfo(request);
    }

    @Operation(summary = "获取当前用户权限", description = "包括角色、应用、工作组")
    @RequestMapping(value = "/userPower/{topUnit}", method = RequestMethod.GET)
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public UserPowerInfo currentUserPowerInfo(@PathVariable String topUnit, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return SecurityMetadata.getUserPowerInfo(topUnit, userInfo.getUserCode());
    }

    //------------验证码------------------------------------------------------------------------------------------------

    @Operation(summary = "发送验证码 - 在用户注册 和修改 手机号、email账号时使用")
    @PostMapping(value = "/sendVerifyCode")
    @WrapUpResponseBody
    public ResponseData sendVerifyCode(@RequestBody VerifyCodeDto verifyCode, HttpServletRequest request) {
        String sessionCode = StringBaseOpt.objectToString(
                request.getSession().getAttribute(
                        CaptchaImageUtil.SESSIONCHECKCODE));
        request.getSession().setAttribute(
                CaptchaImageUtil.SESSIONCHECKCODE, CaptchaImageUtil.getRandomString(6));
        boolean checkResult = CaptchaImageUtil.checkcodeMatch(sessionCode, verifyCode.getCaptchaCode());
        if(!checkResult){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "请输入正确的验证码！");
        }
        return codeVerifyManager.sendVerifyCode(verifyCode, SessionDataUtils.getSessionUser(request));
    }

    @Operation(
            summary = "获取当前用户应用接口权限",
            description = "根据用户角色获取在指定应用下有权限访问的API接口ID集合，用于前端权限控制"
    )
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", description = "成功获取用户接口权限列表",
                    content = @Content(mediaType = "application/json",
                            schema = @Schema(implementation = Set.class),
                            examples = @ExampleObject(value = "[\"api001\",\"api002\",\"api003\"]"))),
            @ApiResponse(responseCode = "403", description = "用户无权限访问该应用"),
            @ApiResponse(responseCode = "404", description = "应用不存在或未配置租户信息")
    })
    @RequestMapping(value = "/power/{applicationId}", method = RequestMethod.GET)
    @WrapUpResponseBody
    public Set<String> currentUserOptPowers(
            @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
            @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return userAuthManager.getUserOptPowers(userInfo.getUserCode(), applicationId);
    }

}
