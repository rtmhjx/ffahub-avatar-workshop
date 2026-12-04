/* Minimal raw-memory ABI for libclamav. No upload parsing before confinement. */
#include <clamav.h>
#include <time.h>
static struct cl_engine *engine;
unsigned int daily_version, main_version, signatures;
const char *aw_engine(void) { return cl_retver(); }
int aw_init(void) {
    if (cl_init(CL_INIT_DEFAULT)!=CL_SUCCESS || !(engine=cl_engine_new())) return 1;
    if (cl_engine_set_str(engine,CL_ENGINE_CVDCERTSDIR,"/opt/avatar-workshop/av/etc/clamav/certs")) return 2;
    const char *path[]={"/var/lib/workshop-av-db/main.cvd","/var/lib/workshop-av-db/daily.cvd"};
    for(int i=0;i<2;i++) {
        struct cl_cvd *head=cl_cvdhead(path[i]);
        if (!head) return 3;
        time_t age=time(NULL)-head->stime;
        if (i && (age>7*86400 || age < -86400)) return 4;
        if(i) daily_version=head->version; else main_version=head->version;
        cl_cvdfree(head);
        /* Official CVD signatures only, with bytecode disabled. */
        if(cl_load(path[i],engine,&signatures,CL_DB_OFFICIAL_ONLY)!=CL_SUCCESS) return 5;
    }
    if(signatures<1000000 || cl_engine_compile(engine)!=CL_SUCCESS) return 6;
    return 0;
}
int aw_scan(const char *bytes, size_t count) {
    if(!count) return 0;
    cl_fmap_t *map=cl_fmap_open_memory(bytes,count);
    if(!map) return -1;
    struct cl_scan_options opt={0};
    opt.general=CL_SCAN_GENERAL_UNPRIVILEGED;
    /* The sandbox verifies ZIPs itself and feeds raw members. */
    const char *virus=NULL;
    unsigned long scanned=0;
    cl_error_t rc=cl_scanmap_callback(map,NULL,&virus,&scanned,engine,&opt,NULL);
    cl_fmap_close(map);
    return rc==CL_CLEAN?0:(rc==CL_VIRUS?1:-1);
}
